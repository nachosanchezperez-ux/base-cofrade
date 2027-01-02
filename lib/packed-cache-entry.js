import { promisify } from 'node:util'
import { gunzipSync, gzip } from 'node:zlib'

const compress = promisify(gzip)

// Next no guarda en su caché de datos las entradas de más de 2 MB: avisa en el
// registro y cada visita vuelve a leerlo todo de Supabase. El 01/01/2027 la
// Agenda ocupaba 1,76 MB y las igualás 1,32 MB, con la Cuaresma por delante
// (HC-STABILITY-2027-01). Guardadas comprimidas ocupan alrededor de una décima parte.
export async function packCacheEntry(value) {
  return (await compress(JSON.stringify(value))).toString('base64')
}

// Síncrona a propósito: si espera a otro hilo, React envía antes el armazón y la
// Agenda en caché llega en un segundo trozo, oculto para quien no ejecuta JavaScript.
export function unpackCacheEntry(packed) {
  return JSON.parse(gunzipSync(Buffer.from(packed, 'base64')).toString('utf8'))
}
