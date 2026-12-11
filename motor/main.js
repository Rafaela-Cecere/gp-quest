// Punto de entrada: carga los datos del juego y arranca Phaser.
// Si es la primera vez, muestra la intro mientras el juego carga por detrás.

import { EscenaMundo } from './escena-mundo.js?v=20261211035839';
import { cargarDatos, texturasUsadas, repartirTexturas } from './datos.js?v=20261211035839';
import { cargarColision } from './colision.js?v=20261211035839';
import { prepararLienzos } from './texturas.js?v=20261211035839';
import { Estado } from './estado.js?v=20261211035839';
import { Intro } from './intro.js?v=20261211035839';
import { AvisoGirar, hayQueAvisarGirar } from './aviso-girar.js?v=20261211035839';
import { PantallaCarga } from './pantalla-carga.js?v=20261211035839';

// Los personajes a menos de esta distancia del inicio (en píxeles del mapa) se cargan antes de empezar.
const RADIO_CARGA_INICIAL = 4000;
// Píxeles reales por punto de pantalla con que se dibuja el juego (ver más abajo, en "Nitidez").
// Con ?densidad=1 se ve como antes (para comparar).
const DENSIDAD = Number(new URLSearchParams(location.search).get('densidad')) ||
  Math.min(2, Math.max(1, window.devicePixelRatio || 1));

function mostrarError(mensaje) {
  const el = document.createElement('div');
  el.className = 'error-carga';
  el.textContent = mensaje;
  document.body.appendChild(el);
}

// La intro sale solo la primera vez que se abre el juego en este navegador, o después de
// reiniciar la partida (no al probar un diálogo con ?hablar=). Con ?intro se fuerza.
function empezarIntro(datos, estado) {
  const params = new URLSearchParams(location.search);
  const config = datos.mundo.intro;
  if (!config.lineas?.length || params.has('sinIntro') || params.has('hablar') || params.has('desafio')) return null;
  if (estado.introVista && !params.has('intro')) return null;
  const total = datos.personajes.filter(p => p.dialogos?.length && !p.agendaAlFinal && !p.noCuenta).length;
  return new Intro(config, {
    conocidas: estado.contactos.length, total,
    desafiados: estado.desafiosJugados().length, equipo: estado.equipo().length,
  });
}

async function iniciar() {
  if (location.protocol === 'file:') {
    mostrarError('Abrí el juego con Abrir-Juego.bat (no haciendo doble click en index.html).');
    return;
  }
  const cargando = document.createElement('div');
  cargando.className = 'cargando';
  cargando.textContent = 'Cargando…';
  document.body.appendChild(cargando);
  let carga = null;
  try {
    const datos = await cargarDatos();
    // Un solo estado de la partida, compartido con la escena del juego.
    datos.estado = new Estado();
    datos.estado.mundo = datos.mundo;
    datos.estado.personajes = datos.personajes;
    // Pantalla de carga con el bondi y una barra. Queda debajo del aviso y de la intro:
    // se ve cuando ellos terminan y el juego todavía no está listo.
    cargando.remove();
    carga = new PantallaCarga(datos.mundo.intro);
    // En el celular, siempre primero el aviso de girar (su toque pone pantalla completa);
    // después la intro, si corresponde. Mientras tanto el juego carga por detrás.
    const aviso = hayQueAvisarGirar(datos.mundo.intro) ? new AvisoGirar(datos.mundo.intro) : null;
    const intro = empezarIntro(datos, datos.estado);
    let introLista = Promise.resolve();
    if (aviso || intro) {
      // Mientras estén en pantalla, el juego no arranca (ni la música, ni el aviso del objetivo).
      let avisar;
      datos.intro = { activa: true, terminada: new Promise(r => { avisar = r; }), avisar };
      introLista = (async () => {
        if (aviso) {
          await aviso.tocado;
          // Al tocar, el aviso se va enseguida: si el juego sigue cargando se ve el bondi con la barra.
          aviso.ocultar();
        }
        if (intro) await intro.correr(carga);
      })();
    }

    // Para empezar solo hacen falta las imágenes de lo que está cerca del inicio; los personajes
    // lejanos y los premios bajan por detrás ya jugando (ver EscenaMundo.cargarRestoDeImagenes).
    const desde = new URLSearchParams(location.search).get('desde')?.split(',').map(Number);
    const inicio = desde?.length === 2 ? { x: desde[0], y: desde[1] } : datos.mundo.jugador.inicio;
    const { ahora, despues } = repartirTexturas(texturasUsadas(datos), inicio, RADIO_CARGA_INICIAL);
    const [colision, lienzos] = await Promise.all([
      cargarColision(datos.mundo.mapa, f => carga.avance('colision', f)),
      prepararLienzos(ahora, 8, f => carga.avance('imagenes', f)),
    ]);
    datos.colision = colision;
    datos.lienzos = lienzos;
    datos.lienzosPendientes = despues;
    // Espera la tipografía pixel (sin bloquear si no hay internet).
    await Promise.race([
      Promise.all([
        document.fonts.load('24px "Pixelify Sans"'),
        document.fonts.load('24px "Tiny5"', '0123456789'),
      ]).catch(() => {}),
      new Promise(r => setTimeout(r, 1500)),
    ]);

    // Nitidez: en celulares (y pantallas retina) cada punto de la pantalla tiene 2 o 3 píxeles reales.
    // Si el juego se dibuja al tamaño "en puntos", el navegador lo estira y se ve borroso y pixelado.
    // Por eso se dibuja con DENSIDAD píxeles por punto y el lienzo se muestra achicado a su tamaño.
    // (Máximo 2: más que eso casi no se nota y le exige mucho al celular.)
    const contenedor = document.getElementById('juego');
    datos.densidad = DENSIDAD;
    const medida = () => [Math.max(1, contenedor.clientWidth), Math.max(1, contenedor.clientHeight)];
    const [ancho, alto] = medida();
    const juego = new Phaser.Game({
      type: Phaser.AUTO,
      parent: 'juego',
      backgroundColor: '#14141f',
      pixelArt: true,
      scale: { mode: Phaser.Scale.NONE, width: ancho * DENSIDAD, height: alto * DENSIDAD, zoom: 1 / DENSIDAD },
    });
    const ajustarTamano = () => {
      const [w, h] = medida();
      if (juego.scale.width !== w * DENSIDAD || juego.scale.height !== h * DENSIDAD) juego.scale.resize(w * DENSIDAD, h * DENSIDAD);
      juego.canvas.style.width = `${w}px`;
      juego.canvas.style.height = `${h}px`;
      juego.scale.refresh();
    };
    // Al girar el celular, algunos navegadores avisan antes de tener el tamaño nuevo:
    // se vuelve a medir un rato después para no quedar con el tamaño viejo.
    const remedir = () => [0, 100, 400, 1000].forEach(ms => setTimeout(ajustarTamano, ms));
    juego.events.once('ready', ajustarTamano);
    addEventListener('orientationchange', remedir);
    addEventListener('resize', remedir);
    screen.orientation?.addEventListener('change', remedir);
    document.addEventListener('fullscreenchange', remedir);
    // Listo de verdad cuando la escena terminó de cargar sus cosas y de armarse.
    datos.alCargarEscena = f => carga.avance('juego', f * 0.9);
    const listo = new Promise(r => { datos.alEscenaLista = r; });
    juego.scene.add('mundo', EscenaMundo, true, datos);
    window.juego = juego; // acceso desde la consola del navegador, para revisar problemas

    await listo;
    carga.avance('juego', 1);
    const sacarCarga = carga.terminar();
    if (aviso || intro) {
      // Cuando terminan el aviso y la intro y el juego ya está listo, fundido al juego.
      await introLista;
      if (intro) {
        // Recién al terminarla (o saltearla) queda anotada como vista.
        datos.estado.introVista = true;
        datos.estado.guardar();
        await intro.ocultar();
      }
      await sacarCarga;
      datos.intro.activa = false;
      datos.intro.avisar();
    }
  } catch (e) {
    console.error(e);
    cargando.remove();
    carga?.el.remove();
    mostrarError(e.message);
  }
}

iniciar();
