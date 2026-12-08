// Carga de los datos del juego (los mismos que edita el editor visual).

export const ARCHIVOS = {
  mundo: 'datos/mundo.json',
  personajes: 'datos/personajes.json',
  dialogos: 'datos/dialogos.json',
};

// En la versión publicada, el código se pide con ?v=<sello de la publicación> (lo agrega
// herramientas/publicar.ps1). Los datos se piden con el mismo sello, así nunca se mezclan
// datos de una publicación con código de otra. En esta PC no hay sello.
const VERSION = new URL(import.meta.url).searchParams.get('v');

async function cargarJSON(ruta) {
  const respuesta = await fetch(VERSION ? `${ruta}?v=${VERSION}` : ruta, { cache: 'no-store' });
  if (!respuesta.ok) throw new Error(`No se pudo cargar ${ruta}`);
  try {
    return await respuesta.json();
  } catch (e) {
    throw new Error(`Hay un error de formato en ${ruta}: ${e.message}`);
  }
}

export async function cargarDatos() {
  const [mundo, personajes, dialogos] = await Promise.all([
    cargarJSON(ARCHIVOS.mundo),
    cargarJSON(ARCHIVOS.personajes),
    cargarJSON(ARCHIVOS.dialogos),
  ]);
  return { mundo: normalizarMundo(mundo), personajes, dialogos };
}

// Completa las listas que pueden faltar en archivos viejos.
export function normalizarMundo(mundo) {
  for (const lista of ['objetos', 'sonidos', 'particulas', 'eventos', 'trafico']) mundo[lista] ??= [];
  mundo.musica ??= { archivo: '', volumen: 0.5 };
  mundo.altoPersonaje ??= 192;
  mundo.intro ??= {};
  return mundo;
}

// Alto en pantalla de un personaje (los animales u otros pueden tener su propio alto).
export const altoDe = (p, mundo) => p.alto || mundo.altoPersonaje;

// Todas las imágenes de un personaje, según hacia dónde mira.
export function spritesDe(p) {
  return {
    frente: p.sprite,
    espalda: p.spriteEspalda || p.sprite,
    lado: p.spriteLado || p.sprite,
    // Caminando de costado: cuadros que se intercalan con el sprite de costado.
    caminando: p.caminando?.length ? p.caminando : null,
    // Caminando de frente y de espalda: el ciclo completo de cuadros, en orden.
    caminandoFrente: p.caminandoFrente?.length ? p.caminandoFrente : null,
    caminandoEspalda: p.caminandoEspalda?.length ? p.caminandoEspalda : null,
  };
}

// Qué imágenes hay que preparar y a qué tamaño: [{ ruta, alto }].
// Las de los personajes llevan también dónde está (x, y), y los premios "tarde": main.js los usa para
// cargar al principio solo lo que se ve cerca del inicio, y el resto por detrás ya jugando.
export function texturasUsadas({ mundo, personajes, dialogos }) {
  const pedidos = [];
  const agregarPersonaje = (p, grupo) => {
    const alto = altoDe(p, mundo);
    const todas = [p.sprite, p.spriteEspalda, p.spriteLado,
      ...(p.caminando || []), ...(p.caminandoFrente || []), ...(p.caminandoEspalda || []),
      ...Object.values(p.quieto || {}), ...(p.animacion?.cuadros || [])];
    for (const ruta of todas) {
      if (ruta) pedidos.push(grupo ? { ruta, alto, grupo } : { ruta, alto, x: p.x, y: p.y });
    }
  };
  // Los cuadros del jugador se recortan todos con el mismo marco (ver prepararLienzos):
  // así no cambia de tamaño ni se corre al pasar de una imagen a otra.
  agregarPersonaje(mundo.jugador, 'jugador');
  personajes.forEach(p => agregarPersonaje(p));
  for (const o of mundo.objetos) {
    pedidos.push({ ruta: o.imagen, alto: o.alto || 0 });
    if (o.copa) pedidos.push({ ruta: o.copa, alto: o.alto || 0 });
  }
  for (const t of mundo.trafico) for (const ruta of t.imagenes || []) pedidos.push({ ruta, alto: t.largo || 0 });
  const premio = (ruta, alto) => pedidos.push({ ruta, alto, tarde: true });
  if (mundo.arboles?.premio) premio(mundo.arboles.premio, mundo.arboles.altoPremio || 110);
  for (const p of premiosDeMinijuegos(mundo)) {
    if (p?.imagen) premio(p.imagen, p.alto || 110);
  }
  if (dialogos) {
    for (const ef of todosLosEfectos({ mundo, dialogos })) {
      if (ef.tipo === 'premio' && ef.imagen) premio(ef.imagen, ef.alto || 110);
    }
  }
  return pedidos;
}

// Reparte las imágenes en las que hacen falta para empezar (el jugador, los objetos y los personajes
// a menos de "radio" del inicio) y las que pueden bajar después, ordenadas de la más cercana a la más lejana.
export function repartirTexturas(pedidos, inicio, radio) {
  const distancia = p => (p.x == null ? 0 : Math.hypot(p.x - inicio.x, p.y - inicio.y));
  const ahora = new Map(), despues = new Map();
  for (const p of pedidos) {
    if (!p.ruta) continue;
    const clave = `${p.ruta}#${Math.round(p.alto || 0)}`;
    if (p.tarde || distancia(p) > radio) {
      const d = p.tarde ? Infinity : distancia(p);
      if (!despues.has(clave) || despues.get(clave).d > d) despues.set(clave, { ...p, d });
    } else ahora.set(clave, p);
  }
  for (const clave of ahora.keys()) despues.delete(clave);
  return { ahora: [...ahora.values()], despues: [...despues.values()].sort((a, b) => a.d - b.d) };
}

const EXT_IMAGEN = /\.(png|jpe?g|gif|webp)$/i;
const EXT_AUDIO = /\.(mp3|ogg|wav)$/i;
const EXT_VIDEO = /\.(webm|mp4)$/i;
export const esImagen = ruta => EXT_IMAGEN.test(ruta);
export const esAudio = ruta => EXT_AUDIO.test(ruta);
export const esVideo = ruta => EXT_VIDEO.test(ruta);

// Premios al ganar o perder los minijuegos (frutas y ping pong).
const premiosDeMinijuegos = mundo => [mundo.fruitNinja, mundo.pingPong].flatMap(m => [m?.premioGanar, m?.premioPerder]);

// Recorre todos los efectos (diálogos, eventos y objetos que se tocan) para saber qué hay que precargar.
function* todosLosEfectos({ mundo, dialogos }) {
  for (const d of Object.values(dialogos)) {
    for (const nodo of Object.values(d.nodos || {})) {
      for (const op of nodo.opciones || []) yield* op.efectos || [];
    }
  }
  for (const ev of mundo.eventos) yield* ev.efectos || [];
  for (const o of mundo.objetos) yield* o.alTocar || [];
}

// Todos los audios que usa el juego, para precargarlos. La música no: se baja por detrás (escena-mundo.js).
export function audiosUsados(datos) {
  const { mundo } = datos;
  const audios = new Set();
  for (const s of mundo.sonidos) audios.add(s.archivo);
  if (mundo.jugador.sonidoPasos) audios.add(mundo.jugador.sonidoPasos);
  if (mundo.arboles?.sonidoPremio) audios.add(mundo.arboles.sonidoPremio);
  for (const p of premiosDeMinijuegos(mundo)) if (p?.sonido) audios.add(p.sonido);
  for (const ef of todosLosEfectos(datos)) {
    if (ef.tipo === 'sonido' && ef.archivo) audios.add(ef.archivo);
    if (ef.tipo === 'premio' && ef.sonido) audios.add(ef.sonido);
  }
  audios.delete(undefined);
  audios.delete('');
  return audios;
}
