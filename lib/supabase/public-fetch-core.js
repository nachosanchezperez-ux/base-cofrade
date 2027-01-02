const RETRYABLE_METHODS = new Set(['GET', 'HEAD'])
// Errores de pasarela (Cloudflare delante de Supabase): son transitorios y una
// lectura repetida suele responder bien. Un 502 a las 04:24 UTC del 15/10/2026
// hizo fallar la regeneración de /hermandades/pasion-y-muerte.
// postgrest-js 2.112 ya reintenta 503 y 520 por su cuenta
// (RETRYABLE_STATUS_CODES); aquí solo se cubren los que no reintenta.
const RETRYABLE_STATUSES = new Set([502, 504])
export const DEFAULT_PUBLIC_QUERY_TIMEOUT_MS = 15_000
export const DEFAULT_PUBLIC_QUERY_RETRY_DELAY_MS = 125
export const DEFAULT_PUBLIC_QUERY_MAX_CONCURRENCY = 2
// Cortacircuitos (HC-ESTABILIDAD-RECURRENCIA-02, 15/12/2026). Del 14/12 a las
// 22:52 al 23:13 UTC, Supabase dejó de responder (522/525 de su pasarela) y cada
// lectura esperaba su presupuesto completo en la cola de dos: fichas de 300 s.
// Tras N fallos de servidor seguidos, las lecturas fallan al momento durante el
// enfriamiento y las páginas sirven su última copia, como ya hacían al final.
export const DEFAULT_PUBLIC_QUERY_BREAKER_THRESHOLD = 3
export const DEFAULT_PUBLIC_QUERY_BREAKER_COOLDOWN_MS = 20_000
// Errores de pasarela que significan «el servidor no está» (Cloudflare 52x y
// 544 de Storage/PostgREST por base de datos sin respuesta).
const SERVER_DOWN_STATUSES = new Set([520, 521, 522, 523, 524, 525, 526, 527, 544])

function positiveMilliseconds(value, fallback) {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function positiveInteger(value, fallback) {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

export function publicQueryFetchPolicy(env = process.env) {
  const attemptTimeoutMs = positiveMilliseconds(
    env.SUPABASE_PUBLIC_QUERY_TIMEOUT_MS,
    DEFAULT_PUBLIC_QUERY_TIMEOUT_MS
  )
  const retryDelayMs = positiveMilliseconds(
    env.SUPABASE_PUBLIC_QUERY_RETRY_DELAY_MS,
    DEFAULT_PUBLIC_QUERY_RETRY_DELAY_MS
  )
  const totalTimeoutMs = positiveMilliseconds(
    env.SUPABASE_PUBLIC_QUERY_TOTAL_TIMEOUT_MS,
    (attemptTimeoutMs * 2) + retryDelayMs
  )
  const maxConcurrency = positiveInteger(
    env.SUPABASE_PUBLIC_QUERY_MAX_CONCURRENCY,
    DEFAULT_PUBLIC_QUERY_MAX_CONCURRENCY
  )

  // 0 desactiva el cortacircuitos.
  const breakerThreshold = Number.isInteger(Number(env.SUPABASE_PUBLIC_QUERY_BREAKER_THRESHOLD))
    && Number(env.SUPABASE_PUBLIC_QUERY_BREAKER_THRESHOLD) >= 0
    ? Number(env.SUPABASE_PUBLIC_QUERY_BREAKER_THRESHOLD)
    : DEFAULT_PUBLIC_QUERY_BREAKER_THRESHOLD
  const breakerCooldownMs = positiveMilliseconds(
    env.SUPABASE_PUBLIC_QUERY_BREAKER_COOLDOWN_MS,
    DEFAULT_PUBLIC_QUERY_BREAKER_COOLDOWN_MS
  )

  return {
    attemptTimeoutMs,
    totalTimeoutMs,
    retryDelayMs,
    maxConcurrency,
    breakerThreshold,
    breakerCooldownMs,
  }
}

function circuitOpenError(retryInMs) {
  const error = new Error(`Supabase public reads paused for ${Math.max(0, Math.round(retryInMs))} ms after repeated server failures`)
  error.name = 'PublicQueryCircuitOpenError'
  return error
}

// Fallo que indica servidor caído (no un error de la consulta ni del llamante).
export function isServerDownFailure({ error = null, response = null } = {}) {
  if (response) return SERVER_DOWN_STATUSES.has(response.status)
  if (!error) return false
  if (['PublicQueryTimeoutError', 'PublicQueryAttemptTimeoutError', 'PublicQueryQueueTimeoutError'].includes(error.name)) return true
  // fetch sin conexión (undici): «TypeError: fetch failed».
  return error.name === 'TypeError' && /fetch failed/i.test(String(error.message || ''))
}

// Estado por proceso: cerrado → abierto (falla al momento) → de prueba (una sola
// lectura sondea; si responde, se cierra; si no, vuelve a abrirse).
export function createPublicQueryBreaker({ threshold, cooldownMs, now = () => Date.now(), onChange = null } = {}) {
  let failures = 0
  let openedAt = 0
  let state = 'closed'
  let probing = false

  const set = (next) => {
    if (state === next) return
    state = next
    onChange?.({ state, failures })
  }

  return {
    get state() { return state },
    // Devuelve null si se puede leer, o el error con el que fallar ya.
    admit() {
      if (!threshold || state === 'closed') return null
      const elapsed = now() - openedAt
      if (state === 'open' && elapsed >= cooldownMs) set('half-open')
      if (state === 'half-open' && !probing) {
        probing = true
        return null
      }
      return circuitOpenError(cooldownMs - elapsed)
    },
    success() {
      probing = false
      failures = 0
      set('closed')
    },
    failure() {
      probing = false
      if (!threshold) return
      failures += 1
      if (state === 'half-open' || failures >= threshold) {
        openedAt = now()
        set('open')
      }
    },
    // La lectura terminó por algo ajeno al servidor (p. ej. la canceló quien
    // llamaba): libera el turno de prueba sin cambiar el estado.
    release() { probing = false },
  }
}

function queueTimeoutError(timeoutMs) {
  const error = new Error(`Supabase public request queue timed out after ${timeoutMs} ms`)
  error.name = 'PublicQueryQueueTimeoutError'
  return error
}

function createConcurrencyGate(limit) {
  let active = 0
  const queue = []

  function drain() {
    while (active < limit && queue.length > 0) {
      const entry = queue.shift()
      if (entry.settled) continue

      entry.settled = true
      clearTimeout(entry.timeout)
      entry.signal?.removeEventListener('abort', entry.abort)
      active += 1
      entry.resolve(() => {
        active -= 1
        drain()
      })
    }
  }

  return function acquire(signal, timeoutMs) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(signal.reason || new Error('Supabase public request aborted by caller'))
        return
      }

      const entry = {
        settled: false,
        signal,
        resolve,
        reject,
        abort: null,
        timeout: null,
      }

      const rejectEntry = (error) => {
        if (entry.settled) return
        entry.settled = true
        clearTimeout(entry.timeout)
        signal?.removeEventListener('abort', entry.abort)
        reject(error)
      }

      entry.abort = () => rejectEntry(
        signal?.reason || new Error('Supabase public request aborted by caller')
      )
      signal?.addEventListener('abort', entry.abort, { once: true })
      entry.timeout = setTimeout(
        () => rejectEntry(queueTimeoutError(timeoutMs)),
        timeoutMs
      )

      queue.push(entry)
      drain()
    })
  }
}

function requestMethod(input, init = {}) {
  if (init.method) return String(init.method).toUpperCase()

  if (typeof Request !== 'undefined' && input instanceof Request) {
    return String(input.method || 'GET').toUpperCase()
  }

  return 'GET'
}

function requestSignal(input, init = {}) {
  if (init.signal) return init.signal

  if (typeof Request !== 'undefined' && input instanceof Request) {
    return input.signal
  }

  return undefined
}

// Identifica dos lecturas iguales: misma dirección, método y cabeceras (incluida
// la autorización). null si no se puede compartir con seguridad.
function sharedReadKey(input, init = {}) {
  if (requestSignal(input, init) || init.body) return null
  if (typeof Request !== 'undefined' && input instanceof Request) return null
  const headers = [...new Headers(init.headers || {})].sort(([a], [b]) => (a < b ? -1 : 1))
  return JSON.stringify([requestMethod(input, init), String(input), headers])
}

function attemptTimeoutError(timeoutMs, cause) {
  const error = new Error(`Supabase public request attempt timed out after ${timeoutMs} ms`)
  error.name = 'PublicQueryAttemptTimeoutError'
  if (cause !== undefined) error.cause = cause
  return error
}

function totalTimeoutError(totalTimeoutMs, attempts, cause) {
  const error = new Error(
    `Supabase public request timed out after ${totalTimeoutMs} ms across ${attempts} attempts`
  )
  error.name = 'PublicQueryTimeoutError'
  if (cause !== undefined) error.cause = cause
  return error
}

function isAttemptTimeout(error) {
  return error?.name === 'PublicQueryAttemptTimeoutError'
}

async function abortableDelay(milliseconds, signal) {
  if (milliseconds <= 0) return

  await new Promise((resolve, reject) => {
    let timeout

    const abort = () => {
      clearTimeout(timeout)
      reject(signal?.reason || new Error('Supabase public retry aborted by caller'))
    }

    if (signal?.aborted) {
      abort()
      return
    }

    signal?.addEventListener('abort', abort, { once: true })
    timeout = setTimeout(() => {
      signal?.removeEventListener('abort', abort)
      resolve()
    }, milliseconds)
  })
}

async function fetchAttempt(fetchImpl, input, init, timeoutMs, upstreamSignal) {
  const controller = new AbortController()
  let timedOut = false

  const abortFromUpstream = () => controller.abort(upstreamSignal?.reason)

  if (upstreamSignal?.aborted) abortFromUpstream()
  else upstreamSignal?.addEventListener('abort', abortFromUpstream, { once: true })

  const timeout = setTimeout(() => {
    timedOut = true
    controller.abort(attemptTimeoutError(timeoutMs))
  }, timeoutMs)

  try {
    return await fetchImpl(input, { ...init, signal: controller.signal })
  } catch (error) {
    if (timedOut) throw attemptTimeoutError(timeoutMs, error)
    throw error
  } finally {
    clearTimeout(timeout)
    upstreamSignal?.removeEventListener('abort', abortFromUpstream)
  }
}

export function createPublicQueryFetch(
  fetchImpl,
  {
    env = process.env,
    now = () => Date.now(),
    sleep = abortableDelay,
    onRetry = null,
    onCircuitChange = null,
  } = {}
) {
  if (typeof fetchImpl !== 'function') {
    throw new TypeError('createPublicQueryFetch necesita una implementación de fetch')
  }

  const policy = publicQueryFetchPolicy(env)
  const acquire = createConcurrencyGate(policy.maxConcurrency)
  const breaker = createPublicQueryBreaker({
    threshold: policy.breakerThreshold,
    cooldownMs: policy.breakerCooldownMs,
    now,
    onChange: onCircuitChange,
  })

  // Lecturas iguales que aún esperan turno (HC-STABILITY-2027-01). Si llegan a la
  // vez varias fichas sin caché, todas piden la Agenda, las noticias o las igualás:
  // se lee una vez y se reparte. Solo se comparte antes de salir hacia Supabase,
  // así nadie recibe un dato leído antes de haberlo pedido.
  const waitingReads = new Map()

  async function guardedFetch(input, init = {}) {
    if (!RETRYABLE_METHODS.has(requestMethod(input, init))) return fetchPublicQuery(input, init)

    const key = sharedReadKey(input, init)
    const waiting = key && breaker.state === 'closed' ? waitingReads.get(key) : null
    if (waiting) {
      waiting.shared = true
      return (await waiting.promise).clone()
    }

    const blocked = breaker.admit()
    if (blocked) throw blocked
    if (!key) return readAndReport(input, init)

    const entry = { shared: false, promise: null }
    const leave = () => { if (waitingReads.get(key) === entry) waitingReads.delete(key) }
    entry.promise = readAndReport(input, init, leave)
    waitingReads.set(key, entry)
    try {
      const response = await entry.promise
      return entry.shared ? response.clone() : response
    } finally {
      leave()
    }
  }

  async function readAndReport(input, init, onDispatch) {
    try {
      const response = await fetchPublicQuery(input, init, onDispatch)
      if (isServerDownFailure({ response })) breaker.failure()
      else breaker.success()
      return response
    } catch (error) {
      if (isServerDownFailure({ error })) breaker.failure()
      else breaker.release()
      throw error
    }
  }
  guardedFetch.breaker = breaker
  return guardedFetch

  async function fetchPublicQuery(input, init = {}, onDispatch = null) {
    const method = requestMethod(input, init)
    const canRetry = RETRYABLE_METHODS.has(method)
    const upstreamSignal = requestSignal(input, init)
    const deadline = now() + policy.totalTimeoutMs
    let attempts = 0
    let lastError = null

    while (attempts < (canRetry ? 2 : 1)) {
      attempts += 1

      const remainingMs = deadline - now()
      if (remainingMs <= 0) {
        throw totalTimeoutError(policy.totalTimeoutMs, attempts - 1 || 1, lastError)
      }

      const attemptTimeoutMs = Math.min(policy.attemptTimeoutMs, remainingMs)
      let release

      try {
        release = await acquire(upstreamSignal, remainingMs)
        const remainingAfterQueueMs = deadline - now()
        if (remainingAfterQueueMs <= 0) {
          throw totalTimeoutError(policy.totalTimeoutMs, attempts - 1 || 1, lastError)
        }

        onDispatch?.()
        const response = await fetchAttempt(
          fetchImpl,
          input,
          init,
          Math.min(attemptTimeoutMs, remainingAfterQueueMs),
          upstreamSignal
        )

        const remainingAfterResponseMs = deadline - now()
        const shouldRetryStatus = canRetry
          && attempts < 2
          && RETRYABLE_STATUSES.has(response?.status)
          && remainingAfterResponseMs > policy.retryDelayMs

        if (!shouldRetryStatus) return response

        // Se descarta la respuesta de error y se libera el turno antes de esperar.
        await response.body?.cancel?.().catch?.(() => {})
        release?.()
        release = null
        lastError = new Error(`Supabase public request returned HTTP ${response.status}`)

        onRetry?.({
          attempt: attempts + 1,
          method,
          reason: 'status',
          status: response.status,
          remainingMs: remainingAfterResponseMs,
        })

        await sleep(
          Math.min(policy.retryDelayMs, Math.max(0, remainingAfterResponseMs - 1)),
          upstreamSignal
        )
        continue
      } catch (error) {
        release?.()
        release = null

        if (upstreamSignal?.aborted) throw error

        if (error?.name === 'PublicQueryQueueTimeoutError') {
          throw totalTimeoutError(policy.totalTimeoutMs, attempts - 1 || 1, error)
        }

        lastError = error
        const timedOut = isAttemptTimeout(error)
        const remainingAfterErrorMs = deadline - now()
        const shouldRetryTimeout = timedOut
          && canRetry
          && attempts < 2
          && remainingAfterErrorMs > policy.retryDelayMs

        if (!shouldRetryTimeout) {
          if (timedOut) {
            throw totalTimeoutError(policy.totalTimeoutMs, attempts, error)
          }

          throw error
        }

        onRetry?.({
          attempt: attempts + 1,
          method,
          reason: 'timeout',
          remainingMs: remainingAfterErrorMs,
        })

        await sleep(
          Math.min(policy.retryDelayMs, Math.max(0, remainingAfterErrorMs - 1)),
          upstreamSignal
        )
      } finally {
        release?.()
      }
    }

    throw totalTimeoutError(policy.totalTimeoutMs, attempts, lastError)
  }
}
