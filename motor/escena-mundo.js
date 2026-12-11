// Escena principal: el mapa de la oficina, el jugador, los personajes y los objetos.
// Todas las posiciones están en píxeles de la imagen del mapa (assets exportados a escala x2).
// La posición de personajes y objetos es la de su base (los pies).

import { CELDA } from './colision.js?v=20261211095115';
import { MapaEnPiezas, medidasMapa } from './mapa.js?v=20261211095115';
import { Controles } from './controles.js?v=20261211095115';
import { Dialogo } from './dialogo.js?v=20261211095115';
import { Interfaz } from './interfaz.js?v=20261211095115';
import { Estado } from './estado.js?v=20261211095115';
import { audiosUsados, altoDe, spritesDe } from './datos.js?v=20261211095115';
import { crearTexturasBase, crearObjeto, crearCopa, crearSpritePersonaje, crearParticulas, crearAgua, profundidad } from './mundo-vista.js?v=20261211095115';
import { claveTextura, registrarLienzos, prepararImagen } from './texturas.js?v=20261211095115';
import { Trafico } from './trafico.js?v=20261211095115';
import { Desafio, precargarDesafio } from './desafio.js?v=20261211095115';
import { FruitNinja, precargarFruitNinja } from './fruit-ninja.js?v=20261211095115';
import { PingPong, precargarPingPong } from './ping-pong.js?v=20261211095115';
import { Poses } from './poses.js?v=20261211095115';
import { Minimapa } from './minimapa.js?v=20261211095115';

const PIES = { ancho: 56, alto: 24 }; // caja de colisión en los pies de cada personaje
const ALTO_BASE_SOLIDA = 40;          // alto de la parte que choca en los objetos sólidos
// Tronco y ramas de los árboles que quedan a la vista debajo de la copa (medido en Arbol.png, de
// 709x804): para cada franja de 16 px (desde x), hasta qué altura sobre la base se ve madera.
// Parado ahí detrás, al personaje le asomarían los pies sobre el tronco o las ramas, así que se
// bloquea. Desde abajo hasta TRONCO.desde ya lo bloquea la colisión del mapa.
const TRONCO = {
  ancho: 709, alto: 804, desde: 100, margen: 10, franja: 16,
  perfil: [[112, 128], [128, 141], [144, 148], [160, 153], [176, 157], [192, 160], [208, 163], [224, 167],
    [240, 245], [256, 246], [272, 234], [288, 231], [304, 274], [320, 272], [336, 295], [352, 295], [368, 302],
    [384, 304], [400, 304], [416, 270], [432, 270], [448, 226], [464, 244], [480, 244], [496, 155], [512, 152],
    [528, 149], [544, 145], [560, 141], [576, 133]],
};
const TILES_VISIBLES = { corto: 8, largo: 13 }; // tiles que entran como mínimo en cada lado de la pantalla
const ESPERA_TRAS_DIALOGO = 300;      // ms, evita reabrir el diálogo con la misma tecla que lo cerró
const MARGEN_EJE = 1.2;               // cerca de la diagonal, el otro eje tiene que ganar por este factor
const ESPERA_GIRO = 80;               // ms que tiene que durar un giro de 90° para que el jugador gire
const OPUESTA = { izquierda: 'derecha', derecha: 'izquierda', frente: 'espalda', espalda: 'frente' };
const CINTURA = 0.55;                 // dónde se parte el personaje para respirar (desde arriba; personaje.cintura lo cambia)
const RESPIRO = 1.03;                 // cuánto se estira el torso al respirar

export class EscenaMundo extends Phaser.Scene {
  constructor() {
    super('mundo');
  }

  init(datos) {
    this.datos = datos;
    this.mundo = datos.mundo;
    this.personajes = datos.personajes;
    this.dialogos = datos.dialogos;
  }

  preload() {
    this.load.on('loaderror', archivo => console.error(`No se pudo cargar: ${archivo.src}`));
    // Para la barra de la pantalla de carga (ver main.js y pantalla-carga.js).
    this.load.on('progress', v => this.datos.alCargarEscena?.(v));

    const j = this.mundo.jugador;
    const desde = new URLSearchParams(location.search).get('desde')?.split(',').map(Number);
    this.inicio = desde?.length === 2 ? { x: desde[0], y: desde[1] } : { x: j.inicio.x, y: j.inicio.y };

    // Mapa en piezas: antes de empezar se cargan solo las que se ven alrededor del inicio
    // (un área de 1,2 piezas, bastante más grande que cualquier pantalla); el resto, ya jugando
    // (y por detrás se van bajando todas, ver cargarRestoDeImagenes).
    this.mapa = new MapaEnPiezas(this, this.mundo.mapa);
    const { anchoPieza, altoPieza } = this.mundo.mapa;
    const AREA_INICIAL = 1.2;
    this.mapa.precargar(new Phaser.Geom.Rectangle(
      this.inicio.x - anchoPieza * AREA_INICIAL / 2, this.inicio.y - altoPieza * AREA_INICIAL / 2,
      anchoPieza * AREA_INICIAL, altoPieza * AREA_INICIAL));

    // Cada audio usa su ruta como nombre. Las imágenes de personajes y objetos ya vienen
    // preparadas a su tamaño (ver main.js y texturas.js).
    for (const ruta of audiosUsados(this.datos)) this.load.audio(ruta, ruta);
  }

  create() {
    this.estado = this.datos.estado ?? new Estado();
    this.estado.mundo ??= this.mundo;
    this.estado.personajes ??= this.personajes;
    crearTexturasBase(this);
    registrarLienzos(this, this.datos.lienzos);
    this.ponerImagenesProvisorias();

    const medidas = medidasMapa(this.mundo.mapa);
    this.anchoMapa = medidas.ancho;
    this.altoMapa = medidas.alto;
    this.mapa.mostrarPrecargadas();
    this.colision = this.datos.colision; // se arma antes de arrancar (ver main.js)

    // Personajes y objetos. Los que tienen diálogos se pueden "hablar".
    this.entidades = [
      ...this.personajes.map(p => this.crearNpc(p)),
      ...this.mundo.objetos.map(o => ({ tipo: 'objeto', datos: o, sprite: crearObjeto(this, o), copa: crearCopa(this, o) })),
    ];
    this.interactuables = this.entidades.filter(e => e.datos.dialogos?.length);
    // Objetos con efectos "al tocar" (como el tacho): también se activan de cerca, como al hablar.
    // Si además tienen un diálogo disponible (el arbusto de Vanessa, después), de cerca se habla.
    this.tocables = this.entidades.filter(e => e.tipo === 'objeto' && e.datos.alTocar?.length);
    for (const e of this.interactuables) e.sprite.setInteractive({ useHandCursor: true });
    for (const e of this.entidades) if (e.tipo === 'objeto' && e.datos.temblequeo) this.temblequear(e);
    for (const e of this.entidades) if (e.tipo === 'objeto' && e.datos.llamarAtencion) this.llamarAtencion(e);
    this.poses = new Poses(this, this.entidades);
    for (const p of this.mundo.particulas) crearParticulas(this, p);
    // Agua con movimiento (la pileta): mundo.json → "agua".
    this.aguas = (this.mundo.agua || []).map(a => crearAgua(this, a));
    this.trafico = new Trafico(this, this.mundo.trafico);

    const j = this.mundo.jugador;
    const params = new URLSearchParams(location.search);
    this.pos = { ...this.inicio };
    this.texturasJugador = this.texturasDe(j);
    this.jugadorSombra = this.add.image(0, 0, 'sombra');
    // Hacia dónde mira al empezar: "frente", "espalda", "izquierda" o "derecha".
    this.direccion = j.mirandoAlInicio || 'frente';
    const inicial = { izquierda: 'lado', derecha: 'lado' }[this.direccion] || this.direccion;
    this.jugador = this.add.image(0, 0, this.texturasJugador[inicial]).setOrigin(0.5, 1)
      .setFlipX(this.direccion === 'izquierda');
    this.paso = 0;
    this.actualizarVisibilidad();
    if (this.choca(this.pos.x, this.pos.y)) console.warn('El jugador empieza dentro de una zona bloqueada.');
    this.ubicarJugador();

    // Indicador sobre lo que se puede hablar.
    this.etiqueta = this.add.text(0, 0, '', {
      resolution: this.datos.densidad || 1, fontFamily: '"Pixelify Sans", monospace', fontSize: '24px', color: '#ffffff',
      backgroundColor: '#1b1b2fdd', padding: { x: 10, y: 4 },
    }).setOrigin(0.5, 1).setDepth(2e5).setVisible(false);
    this.burbuja = this.add.image(0, 0, 'burbuja').setOrigin(0.5, 1).setDepth(2e5).setVisible(false);

    const cam = this.cameras.main;
    cam.setBackgroundColor('#2f4a22'); // mientras carga una pieza se ve "pasto" en vez de negro
    cam.setBounds(0, 0, this.anchoMapa, this.altoMapa);
    cam.startFollow(this.jugador, true, 0.12, 0.12);
    this.ajustarZoom();
    this.scale.on('resize', () => this.ajustarZoom());

    this.interfaz = new Interfaz(this.mundo, this.personajes, this.estado);
    // Botón del mapita (abajo a la derecha), si hay imagen en mundo.json → minimapa.
    if (this.mundo.minimapa?.imagen) {
      this.minimapa = new Minimapa(this.mundo.minimapa, { ancho: this.anchoMapa, alto: this.altoMapa }, () => this.pos);
      this.interfaz.minimapa = this.minimapa;
    }
    this.dialogo = new Dialogo(this.dialogos, this.personajes, this.estado, (e, p) => this.aplicarEfecto(e, p));
    this.controles = new Controles(this, p => this.alTocar(p));
    this.ultimoCierre = 0;
    this.dentroDeEvento = new Set();
    this.iniciarSonidos();

    this.input.keyboard.on('keydown', e => {
      if ([' ', 'Enter', 'e', 'E'].includes(e.key) && this.puedeInteractuar() && this.cercano) {
        this.interactuar(this.cercano);
      }
      if (e.key === 'c' || e.key === 'C') this.alternarDepuracion();
    });
    if (params.has('debug')) this.alternarDepuracion();

    // Los desafíos se bajan por detrás cuando ya arrancó el juego, para que después no esperen.
    Promise.resolve(this.datos.intro?.terminada).then(() => {
      for (const d of Object.values(this.mundo.desafios || {})) precargarDesafio(d);
      precargarFruitNinja(this.mundo.fruitNinja);
      precargarPingPong(this.mundo.pingPong);
    });

    // ?hablar=<id> abre el diálogo de ese personaje al empezar (para probar diálogos rápido).
    // ?desafio=<id> empieza directamente ese desafío.
    const probar = this.interactuables.find(e => e.datos.id === params.get('hablar'));
    // ?frutas / ?pingpong empiezan directamente esos minijuegos (el premio sale del objeto que los abre).
    const conMinijuego = tipo => this.entidades.find(e => e.datos.alTocar?.some(ef => ef.tipo === tipo))?.datos;
    if (params.has('frutas')) {
      Promise.resolve(this.datos.intro?.terminada).then(() => this.empezarFruitNinja(conMinijuego('fruitNinja')));
    } else if (params.has('pingpong')) {
      Promise.resolve(this.datos.intro?.terminada).then(() => this.empezarPingPong(conMinijuego('pingPong')));
    } else if (params.has('desafio')) Promise.resolve(this.datos.intro?.terminada).then(() => this.empezarDesafio(params.get('desafio')));
    else if (probar) this.hablar(probar);
    else if (!this.estado.terminado) {
      // El aviso del objetivo sale cuando termina la intro (si la hay).
      // La primera vez, antes, el tutorial del mapa (ver minimapa.js).
      Promise.resolve(this.datos.intro?.terminada).then(async () => {
        if (this.minimapa && !this.estado.flags['tutorial-mapa']) {
          await new Promise(r => setTimeout(r, 500));
          await this.minimapa.tutorial();
          this.estado.activarFlag('tutorial-mapa');
        }
        this.time.delayedCall(700, () => this.interfaz.mostrarAviso(`Objetivo: ${this.mundo.objetivo.titulo}`, 8));
      });
    }
    // Ya está todo armado: se puede sacar la pantalla de carga.
    this.datos.alEscenaLista?.();
    this.cargarRestoDeImagenes();
  }

  // Las imágenes que no se cargaron antes de empezar (personajes lejos del inicio y premios, ver main.js)
  // arrancan con una imagen transparente del mismo nombre, así todo se arma igual. Cuando llega la
  // de verdad, la reemplaza (ver cargarRestoDeImagenes).
  ponerImagenesProvisorias() {
    this.pendientes = (this.datos.lienzosPendientes || []).filter(p => p.alto);
    for (const p of this.pendientes) {
      const clave = claveTextura(p.ruta, p.alto);
      if (this.textures.exists(clave)) continue;
      const lienzo = document.createElement('canvas');
      lienzo.height = Math.round(p.alto);
      lienzo.width = Math.max(1, Math.round(p.alto * 0.4));
      this.textures.addCanvas(clave, lienzo);
    }
  }

  // Ya jugando (también mientras hablás o jugás un desafío), baja por detrás lo que falta:
  // - las imágenes de los personajes que quedaron lejos, siempre la más cercana a donde estás ahora;
  // - todas las piezas del mapa, también de la más cercana a la más lejana. Así, al caminar
  //   hacia una zona nueva, la pieza ya está bajada y aparece enseguida.
  cargarRestoDeImagenes() {
    const faltan = [...(this.pendientes || [])];
    const distancia = p => (p.x == null ? Infinity : Math.hypot(p.x - this.pos.x, p.y - this.pos.y));
    const siguiente = () => {
      let mejor = -1;
      faltan.forEach((p, i) => { if (mejor < 0 || distancia(p) < distancia(faltan[mejor])) mejor = i; });
      return mejor < 0 ? null : faltan.splice(mejor, 1)[0];
    };
    const trabajar = async () => {
      for (let p; (p = siguiente());) {
        try {
          this.reemplazarTextura(claveTextura(p.ruta, p.alto), await prepararImagen(p.ruta, p.alto));
        } catch (e) {
          console.warn(e.message);
        }
      }
    };
    for (let i = 0; i < 3; i++) trabajar();
    this.minimapa?.precargar();
    // En esta PC el servidor no deja guardar nada en el cache (para ver siempre los cambios), así que ahí no sirve.
    // Con ?bajarMapa se fuerza (para probarlo con Abrir-Juego en modo visitante).
    const enEstaPC = ['localhost', '127.0.0.1'].includes(location.hostname);
    if (!enEstaPC || new URLSearchParams(location.search).has('bajarMapa')) this.mapa.bajarTodas(() => this.pos, 2);
  }

  reemplazarTextura(clave, lienzo) {
    if (!this.sys.isActive() && !this.sys.isPaused()) return;
    const usan = this.children.list.filter(o => o.texture?.key === clave);
    if (this.textures.exists(clave)) this.textures.remove(clave);
    if (lienzo instanceof HTMLCanvasElement) this.textures.addCanvas(clave, lienzo);
    else this.textures.addImage(clave, lienzo);
    for (const o of usan) o.setTexture(clave);
    for (const e of this.entidades) {
      if (e.sprite.texture.key !== clave) continue;
      delete e.altoEtiqueta;
      if (e.anclar) this.poses.poner(e, clave, e.sprite.flipX); // recalcula el ancla con el recorte real
    }
  }

  // Claves de textura de cada dirección de un personaje (frente, espalda, lado, caminando).
  texturasDe(p) {
    const alto = altoDe(p, this.mundo);
    const s = spritesDe(p);
    const clave = ruta => claveTextura(ruta, alto);
    return {
      frente: clave(s.frente), espalda: clave(s.espalda), lado: clave(s.lado),
      caminando: s.caminando?.map(clave) ?? null,
      caminandoFrente: s.caminandoFrente?.map(clave) ?? null,
      caminandoEspalda: s.caminandoEspalda?.map(clave) ?? null,
      // Extras de algunos personajes (ver poses.js): poses de cuando está solo y una animación.
      quieto: p.quieto ? Object.fromEntries(Object.entries(p.quieto).map(([k, r]) => [k, clave(r)])) : null,
      animacion: p.animacion?.cuadros?.length ? p.animacion.cuadros.map(clave) : null,
    };
  }

  crearNpc(datos) {
    const sombra = this.add.image(datos.x, datos.y, 'sombra').setDepth(datos.y - 1);
    const texturas = this.texturasDe(datos);
    const sprite = crearSpritePersonaje(this, datos, texturas.frente);
    if (datos.alto && datos.alto < this.mundo.altoPersonaje) sombra.setScale(datos.alto / this.mundo.altoPersonaje + 0.3);
    // Respiración sutil para que no parezcan estatuas. El personaje va partido en dos a la altura
    // de la cintura: las piernas (el sprite, recortado) quedan quietas y el torso (otra imagen
    // encima) se estira un poquito desde la cintura. Así los pies no suben y bajan. Ver sincronizarTorso.
    const torso = this.add.image(datos.x, datos.y, texturas.frente);
    if (datos.tinte) torso.setTint(sprite.tintTopLeft);
    const respiro = { k: 1 };
    this.tweens.add({
      targets: respiro, k: RESPIRO, duration: 900 + Math.random() * 400,
      yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: Math.random() * 800,
    });
    const entidad = { tipo: 'personaje', datos, sprite, sombra, texturas, torso, respiro };
    this.sincronizarTorso(entidad);
    return entidad;
  }

  // El torso copia todo lo del sprite (imagen, espejado, posición, transparencia, visibilidad…)
  // y solo agrega el estirón de la respiración. El sprite muestra solo las piernas.
  sincronizarTorso(e) {
    const s = e.sprite, t = e.torso;
    if (!t) return;
    t.setVisible(s.visible);
    if (!s.visible) return;
    const f = s.frame, alto = f.height;
    const corte = Math.round(alto * (e.datos.cintura ?? CINTURA)); // px desde arriba
    if (t.frame !== f) t.setTexture(s.texture.key, f.name);
    s.setCrop(0, corte, f.width, alto - corte);
    t.setCrop(0, 0, f.width, corte + 1); // un pixel de más, para que nunca se vea una rayita en la unión
    t.setOrigin(s.originX, corte / alto);
    // El sprite está apoyado en los pies (origen abajo): la cintura queda (alto - corte) más arriba.
    t.setPosition(s.x, s.y - (alto - corte) * s.scaleY);
    t.setScale(s.scaleX, s.scaleY * e.respiro.k);
    t.setFlipX(s.flipX).setAlpha(s.alpha).setAngle(s.angle).setDepth(s.depth + 0.01);
  }

  // Un personaje mira hacia un punto (y deja de cambiar de pose solo hasta mirarAlFrente). Ver poses.js.
  mirarHacia(entidad, x, y) {
    this.poses.mirarHacia(entidad, x, y);
  }

  mirarAlFrente(entidad) {
    this.poses.soltar(entidad);
  }

  iniciarSonidos() {
    const arrancar = () => {
      // La música se baja por detrás (puede ser pesada, no tiene que demorar el inicio)
      // y entra suave cuando termina la intro (si la hay).
      const m = this.mundo.musica;
      if (m.archivo) {
        const descargada = new Promise(r => {
          if (this.cache.audio.exists(m.archivo)) return r();
          this.load.audio(m.archivo, m.archivo);
          this.load.once(`filecomplete-audio-${m.archivo}`, r);
          this.load.start();
        });
        Promise.all([descargada, this.datos.intro?.terminada]).then(() => {
          this.musica = this.sound.add(m.archivo, { loop: true, volume: 0 });
          this.musica.play();
          this.fundirMusica(0, m.volumen ?? 0.15, 3000);
          // Si terminó de bajar justo durante un desafío o minijuego, espera callada hasta que termine.
          if (this.desafioActivo) this.musica.pause();
        });
      }
      this.sonidosAmbiente = this.mundo.sonidos
        .filter(s => this.cache.audio.exists(s.archivo))
        .map(s => {
          const sonido = this.sound.add(s.archivo, { loop: true, volume: 0 });
          sonido.play();
          return { datos: s, sonido };
        });
    };
    this.sonidosAmbiente = [];
    // En el celular el audio recién se habilita con el primer toque.
    if (this.sound.locked) this.sound.once('unlocked', arrancar);
    else arrancar();
  }

  // Zoom según la pantalla: en el lado corto y en el largo tienen que entrar al menos
  // cierta cantidad de tiles (configurable en mundo.json → tilesVisibles). Nunca más que x1
  // (por punto de pantalla: el lienzo tiene "densidad" píxeles por punto, ver main.js).
  ajustarZoom() {
    const { width, height } = this.scale;
    const densidad = this.datos.densidad || 1;
    const tile = this.mundo.tile * this.mundo.escala;
    const minimo = this.mundo.tilesVisibles ?? TILES_VISIBLES;
    const corto = Math.min(width, height), largo = Math.max(width, height);
    let zoom = Math.min(densidad, corto / (minimo.corto * tile), largo / (minimo.largo * tile));
    // Nunca mostrar fuera del mapa.
    zoom = Math.max(zoom, width / this.anchoMapa, height / this.altoMapa);
    this.cameras.main.setZoom(zoom);
    // El personaje va un poco más abajo del medio de la pantalla, para ver mejor hacia dónde caminás
    // (mundo.json → camaraAbajo: fracción de la pantalla; 0 = en el medio). En el celular acostado
    // la pantalla es muy bajita y casi no se notaba, así que ahí va más abajo (camaraAbajoCelular).
    const celular = matchMedia('(pointer: coarse)').matches && width > height;
    const abajo = celular ? this.mundo.camaraAbajoCelular ?? 0.22 : this.mundo.camaraAbajo ?? 0.12;
    this.cameras.main.setFollowOffset(0, abajo * height / zoom);
  }

  update(time, delta) {
    const bloqueado = this.dialogo.abierto || this.interfaz.bloqueaJuego() || this.datos.intro?.activa || this.desafioActivo || this.viajando;
    if (bloqueado) this.controles.cancelar();
    const v = bloqueado ? { x: 0, y: 0 } : this.controles.vector();
    const dt = Math.min(delta, 50) / 1000;
    const velocidad = this.mundo.jugador.velocidad;

    this.actualizarVisibilidad();
    const moviendo = v.x !== 0 || v.y !== 0;
    if (moviendo) {
      this.mover(v.x * velocidad * dt, v.y * velocidad * dt);
      this.paso += dt * 14 * Math.hypot(v.x, v.y);
    } else {
      this.paso = 0;
    }
    this.animarJugador(v, moviendo);
    this.ubicarJugador();
    this.mapa.actualizar(this.cameras.main.worldView);
    this.trafico.update(dt);
    for (const mover of this.aguas) mover(time);
    this.poses.actualizar(dt);
    for (const e of this.entidades) if (e.torso) this.sincronizarTorso(e);
    this.actualizarCercano(time);
    if (!bloqueado) this.revisarEventos();
    this.actualizarVolumenes();
    if (this.textoDepuracion) this.actualizarDepuracion();
  }

  // Personajes y objetos con condición ("si") aparecen o desaparecen según la historia.
  actualizarVisibilidad() {
    for (const e of this.entidades) {
      const visible = this.estado.cumple(e.datos.si, this.personajes);
      if (e.visible === visible) continue;
      e.visible = visible;
      e.sprite.setVisible(visible);
      e.sombra?.setVisible(visible);
      e.copa?.setVisible(visible);
    }
  }

  // Mueve por ejes separados (así se desliza contra las paredes) y en pasos chicos.
  mover(dx, dy) {
    const pasos = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 6));
    const sx = dx / pasos, sy = dy / pasos;
    for (let i = 0; i < pasos; i++) {
      if (sx && !this.choca(this.pos.x + sx, this.pos.y)) this.pos.x += sx;
      if (sy && !this.choca(this.pos.x, this.pos.y + sy)) this.pos.y += sy;
    }
  }

  choca(x, y) {
    const rx = x - PIES.ancho / 2, ry = y - PIES.alto;
    if (this.colision.chocaRect(rx, ry, PIES.ancho, PIES.alto)) return true;
    return this.entidades.some(e => {
      if (!e.visible) return false;
      if (e.tipo === 'personaje') {
        return Math.abs(e.datos.x - x) < PIES.ancho && Math.abs(e.datos.y - y) < PIES.alto;
      }
      // Árboles (objetos con copa): además de la colisión del mapa en la base del tronco, se bloquea
      // la franja de tronco que queda entre esa base y donde empieza la copa. Si no, caminando por
      // detrás se veían los pies del personaje asomando sobre el tronco, justo debajo de la copa.
      if (e.copa && this.chocaTronco(e, rx, ry)) return true;
      if (!e.datos.solido) return false;
      const ancho = e.sprite.displayWidth * 0.8;
      return rx < e.datos.x + ancho / 2 && rx + PIES.ancho > e.datos.x - ancho / 2 &&
        ry < e.datos.y && ry + PIES.alto > e.datos.y - ALTO_BASE_SOLIDA;
    });
  }

  // Elige la imagen del jugador según hacia dónde camina. De costado alterna los cuadros de caminata.
  animarJugador(v, moviendo) {
    const t = this.texturasJugador;
    if (moviendo) this.elegirDireccion(v, !this.moviaAntes);
    else this.cambioPendiente = null;
    this.moviaAntes = moviendo;
    const deCostado = this.direccion === 'izquierda' || this.direccion === 'derecha';
    // Ciclo de caminata de la dirección actual (si hay cuadros para esa dirección).
    let ciclo = null;
    if (deCostado && t.caminando?.length >= 3) {
      // Ciclo completo de costado: los cuadros en orden.
      ciclo = t.caminando;
    } else if (deCostado && t.caminando) {
      // Con uno o dos cuadros: caminar 1, parado, caminar 2, parado…
      ciclo = [t.caminando[0], t.lado, t.caminando[1] || t.caminando[0], t.lado];
    } else if (this.direccion === 'frente') {
      ciclo = t.caminandoFrente;
    } else if (this.direccion === 'espalda') {
      ciclo = t.caminandoEspalda;
    }
    let clave;
    // Qué tan rápido pasan los cuadros, para que los pies acompañen la velocidad (menos = más rápido).
    // "paso" avanza 14 por segundo caminando a fondo; de costado se puede elegir en imágenes por segundo
    // (mundo.json → jugador.fpsCostado, se ajusta en editor/caminata.html).
    const porCuadro = deCostado ? 14 / (this.mundo.jugador.fpsCostado || 11.2) : 1.2;
    if (moviendo && ciclo) clave = ciclo[Math.floor(this.paso / porCuadro) % ciclo.length];
    else clave = deCostado ? t.lado : t[this.direccion];
    // Sonido de pasos: suena al llegar a ciertas imágenes del ciclo. De frente y de espalda, en la primera
    // y en la del medio (uno por pie). De costado, en las que se marcaron en editor/caminata.html
    // (mundo.json → jugador.pasosCostado, posiciones desde 0); si no hay, en la primera y la del medio.
    // Sin cuadros, uno por saltito.
    if (moviendo && ciclo) {
      const cuadro = Math.floor(this.paso / porCuadro) % ciclo.length;
      const marcados = deCostado ? this.mundo.jugador.pasosCostado : null;
      const marcas = marcados?.length ? marcados : [0, Math.floor(ciclo.length / 2)];
      if (cuadro !== this.ultimoCuadroPaso && marcas.includes(cuadro)) this.sonarPaso();
      this.ultimoCuadroPaso = cuadro;
      this.ultimaPisada = null;
    } else if (moviendo) {
      const pisada = Math.floor(this.paso / Math.PI);
      if (pisada !== this.ultimaPisada) this.sonarPaso();
      this.ultimaPisada = pisada;
      this.ultimoCuadroPaso = null;
    } else {
      this.ultimaPisada = null;
      this.ultimoCuadroPaso = null;
    }
    if (this.jugador.texture.key !== clave) this.jugador.setTexture(clave);
    this.jugador.setFlipX(this.direccion === 'izquierda');
    // Si hay cuadros de caminata, no hace falta el saltito que simula los pasos.
    this.saltoActivo = !ciclo;
  }

  // Hacia dónde mira el jugador al caminar. Para que no titile entre costado y frente/espalda:
  // - cerca de la diagonal se queda con el eje que venía (hace falta que el otro gane por un margen);
  // - un giro de 90° espera un instante (si se sueltan dos teclas casi juntas, no llega a girar);
  //   darse vuelta del todo (de izquierda a derecha, de frente a espalda) o arrancar a caminar
  //   es inmediato.
  elegirDireccion(v, arranca) {
    const ax = Math.abs(v.x), ay = Math.abs(v.y);
    const deCostado = this.direccion === 'izquierda' || this.direccion === 'derecha';
    const horizontal = deCostado ? ay <= ax * MARGEN_EJE : ax > ay * MARGEN_EJE;
    const nueva = horizontal ? (v.x < 0 ? 'izquierda' : 'derecha') : (v.y < 0 ? 'espalda' : 'frente');
    if (nueva === this.direccion) {
      this.cambioPendiente = null;
      return;
    }
    const ahora = this.time.now;
    if (this.cambioPendiente?.direccion !== nueva) this.cambioPendiente = { direccion: nueva, desde: ahora };
    if (arranca || OPUESTA[this.direccion] === nueva || ahora - this.cambioPendiente.desde >= ESPERA_GIRO) {
      this.direccion = nueva;
      this.cambioPendiente = null;
    }
  }

  // Cada paso varía un poco el tono para que no suene siempre igual.
  sonarPaso() {
    const j = this.mundo.jugador;
    if (!j.sonidoPasos || this.sound.locked || !this.cache.audio.exists(j.sonidoPasos)) return;
    this.sound.play(j.sonidoPasos, { volume: j.volumenPasos ?? 0.4, detune: Phaser.Math.Between(-150, 150) });
  }

  ubicarJugador() {
    const salto = this.saltoActivo === false ? 0 : Math.abs(Math.sin(this.paso)) * 8;
    this.jugador.setPosition(this.pos.x, this.pos.y - salto).setDepth(this.pos.y);
    this.jugadorSombra.setPosition(this.pos.x, this.pos.y).setDepth(this.pos.y - 1);
  }

  actualizarCercano(time) {
    const rango = this.mundo.distanciaParaHablar;
    let mejor = null, mejorDist = Infinity;
    // Los objetos "al tocar" cuentan solo mientras su condición se cumpla (el tacho, hasta que sale la comadreja).
    const tocables = this.tocables.filter(e => this.estado.cumple(e.datos.alTocarSi, this.personajes));
    const hablables = this.interactuables.filter(e => e.tipo === 'personaje' || this.hayDialogo(e));
    for (const e of new Set([...hablables, ...tocables])) {
      if (!e.visible) continue;
      const d = Math.hypot(e.datos.x - this.pos.x, e.datos.y - this.pos.y);
      if (d <= rango && d < mejorDist) { mejor = e; mejorDist = d; }
    }
    this.cercano = mejor;
    // Al acercarse a alguien, su retrato se va bajando: cuando se abre la charla ya está listo.
    if (mejor) this.dialogo.precargarRetrato(mejor.datos);
    const visible = !!mejor && !this.dialogo.abierto && !this.ocupado;
    this.etiqueta.setVisible(visible && !!mejor.datos.nombre);
    this.burbuja.setVisible(visible);
    if (!visible) return;
    // Altura fija (la primera que se mide): así el nombre no sube y baja con la respiración ni con las poses.
    // En los objetos altos (el aro de básquet) el nombre va a la altura de una cabeza, no arriba de todo:
    // si no, quedaba afuera de la pantalla.
    mejor.altoEtiqueta ??= mejor.tipo === 'objeto'
      ? Math.min(mejor.sprite.displayHeight, this.mundo.altoPersonaje * 1.3)
      : mejor.sprite.displayHeight;
    const cabeza = mejor.datos.y - mejor.altoEtiqueta;
    this.etiqueta.setText(mejor.datos.nombre || '').setPosition(mejor.datos.x, cabeza - 8);
    const alturaEtiqueta = mejor.datos.nombre ? 42 : 0;
    this.burbuja.setPosition(mejor.datos.x, cabeza - 8 - alturaEtiqueta + Math.sin(time / 200) * 4);
  }

  puedeInteractuar() {
    return !this.dialogo.abierto && !this.interfaz.bloqueaJuego() && !this.datos.intro?.activa && !this.desafioActivo && !this.ocupado &&
      performance.now() - this.ultimoCierre > ESPERA_TRAS_DIALOGO;
  }

  // Click o tap. En orden: un objeto que se sacude (árbol, tacho), una zona que se activa al
  // tocarla, y si no, hablar con quien esté cerca (tocando en cualquier lugar).
  // Si no hay nadie cerca y se tocó a alguien lejos, avisa que hay que acercarse.
  alTocar(pointer) {
    if (!this.puedeInteractuar()) return;
    const punto = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const objeto = this.objetoTocableEn(punto.x, punto.y);
    if (objeto) {
      if (objeto === this.cercano && this.hayDialogo(objeto)) this.interactuar(objeto);
      else this.sacudir(objeto);
      return;
    }
    if (this.tocarZona(punto.x, punto.y)) return;
    if (this.cercano) {
      this.interactuar(this.cercano);
      return;
    }
    const tocado = this.interactuables.some(e => e.visible && e.sprite.getBounds().contains(punto.x, punto.y));
    if (tocado) this.textoFlotante('Acercate para interactuar');
  }

  // Zonas de evento marcadas "al tocar": se activan con un click o tap adentro (no caminando).
  tocarZona(x, y) {
    const ev = this.mundo.eventos.find(ev => ev.alTocar &&
      x >= ev.x && x <= ev.x + ev.ancho && y >= ev.y && y <= ev.y + ev.alto);
    if (!ev || !this.estado.cumple(ev.si, this.personajes)) return false;
    if (ev.unaVez) {
      if (this.estado.flags[`evento:${ev.id}`]) return false;
      this.estado.activarFlag(`evento:${ev.id}`);
    }
    for (const efecto of ev.efectos || []) this.aplicarEfecto(efecto, ev);
    return true;
  }

  // Con quien esté cerca: se habla, o si es un objeto "al tocar" (el tacho), se sacude.
  interactuar(entidad) {
    if (entidad.tipo === 'objeto' && this.hayDialogo(entidad)) {
      if (this.tocables.includes(entidad) || entidad.datos.temblequeo) this.sacudir(entidad, true);
      this.hablar(entidad);
    } else if (this.tocables.includes(entidad)) this.sacudir(entidad);
    else this.hablar(entidad);
  }

  // ¿Tiene algún diálogo que se pueda abrir ahora? (Sin sortear los "de vez en cuando".)
  hayDialogo(e) {
    return (e.datos.dialogos || []).some(d => this.estado.cumple(d.si && { ...d.si, azar: undefined }, this.personajes));
  }

  // idDialogo: abre ese diálogo en particular (no el que toque según las condiciones);
  // en ese caso la charla no suma el contacto a la agenda.
  hablar(entidad, idDialogo) {
    this.controles.cancelar();
    if (entidad.datos.id === this.mundo.objetivo?.fundador) this.precargarFestejo();
    this.mirarHacia(entidad, this.pos.x, this.pos.y);
    const datos = idDialogo ? { ...entidad.datos, dialogos: [{ id: idDialogo }] } : entidad.datos;
    this.dialogo.abrir(datos, (p, abandonado) => {
      if (abandonado) this.alAbandonarDialogo(entidad, !idDialogo);
      else this.alTerminarDialogo(entidad, !idDialogo);
    });
  }

  // Se salió con la cruz sin terminar: no sigue con lo que venía después (un desafío, alguien que
  // se va corriendo…), pero la persona igual queda en la agenda: ya la conociste.
  alAbandonarDialogo(entidad, sumaContacto = true) {
    this.ultimoCierre = performance.now();
    this.desafioPendiente = null;
    this.dialogoPendiente = null;
    this.finalPendiente = false;
    this.huidasPendientes = [];
    if (sumaContacto) this.sumarContacto(entidad);
    if (entidad.texturas) this.time.delayedCall(1200, () => {
      if (!(this.dialogo.abierto && this.dialogo.personaje?.id === entidad.datos.id)) this.mirarAlFrente(entidad);
    });
    this.actualizarVisibilidad();
    this.interfaz.actualizar();
  }

  // Suma a la persona a la agenda (con el aviso), si es alguien que va en la agenda.
  sumarContacto(entidad) {
    const p = entidad.datos;
    if (entidad.tipo === 'personaje' && (!p.agendaAlFinal || this.estado.terminado)) {
      if (this.estado.agregarContacto(p.id)) this.interfaz.mostrarAviso(`Nuevo contacto: ${p.nombre}`);
    }
  }

  alTerminarDialogo(entidad, sumaContacto = true) {
    this.ultimoCierre = performance.now();
    // Un rato después vuelve a lo suyo (salvo que ya estén hablando de nuevo con él).
    if (entidad.texturas) this.time.delayedCall(2500, () => {
      if (!(this.dialogo.abierto && this.dialogo.personaje?.id === entidad.datos.id)) this.mirarAlFrente(entidad);
    });
    if (sumaContacto) this.sumarContacto(entidad);
    this.interfaz.actualizar();

    if (this.finalPendiente) {
      this.finalPendiente = false;
      this.celebrar();
      this.time.delayedCall(1500, async () => {
        await this.festejar();
        this.interfaz.mostrarFinal();
      });
    } else if (this.desafioPendiente) {
      const id = this.desafioPendiente;
      this.desafioPendiente = null;
      this.empezarDesafio(id);
    } else if (this.dialogoPendiente) {
      const abrir = this.dialogoPendiente;
      this.dialogoPendiente = null;
      this.time.delayedCall(150, abrir);
    }
    // Un personaje que se va corriendo (efecto "huir"), cuando se cierra el diálogo.
    const huidas = this.huidasPendientes || [];
    this.huidasPendientes = [];
    for (const efecto of huidas) {
      if (efecto.tipo === 'esconderse') this.esconderse(efecto);
      else this.huir(efecto);
    }
  }

  // Sube o baja el volumen de la música de a poco, entre dos valores fijos. No se anima el volumen
  // del sonido directamente: el navegador tarda en aplicarlo y al leerlo devuelve el volumen
  // anterior (por eso la música arrancaba fuerte y después bajaba).
  fundirMusica(desde, hasta, duracion, alTerminar) {
    this.fundidoMusica?.stop();
    const v = { volumen: desde };
    this.musica.setVolume(desde);
    this.fundidoMusica = this.tweens.add({
      targets: v, volumen: hasta, duration: duracion,
      onUpdate: () => this.musica.setVolume(v.volumen),
      onComplete: () => alTerminar?.(),
    });
  }

  // Desafío de preguntas (mundo.json → desafios). Mientras dura, el juego se frena y la música
  // de fondo se calla; al terminar se aplican los efectos de ganar o de perder.
  async empezarDesafio(id) {
    const config = this.mundo.desafios?.[id];
    if (!config) {
      console.warn(`No existe el desafío "${id}".`);
      return;
    }
    this.desafioActivo = true;
    this.controles.cancelar();
    const volumen = this.mundo.musica.volumen ?? 0.15;
    if (this.musica) this.fundirMusica(volumen, 0, 400, () => this.musica.pause());
    const desafio = new Desafio(config);
    // null: salió con la cruz antes de terminar (no gana ni pierde; la próxima vez se repite).
    const gano = await desafio.correr();
    const completosAntes = this.estado.desafiosCompletos();
    // Terminarlo deja "desafio-<id>-jugado" (es lo que cuenta el objetivo) y ganarlo, además, "-ganado".
    if (gano !== null) this.estado.activarFlag(`desafio-${id}-jugado`);
    if (gano) this.estado.activarFlag(`desafio-${id}-ganado`);
    const efectos = gano === null ? [] : (gano ? config.alGanar : config.alPerder) || [];
    for (const efecto of efectos) this.aplicarEfecto(efecto, { id });
    await desafio.cerrar();
    if (this.musica) {
      this.musica.resume();
      this.fundirMusica(0, volumen, 2000);
    }
    this.desafioActivo = false;
    this.ultimoCierre = performance.now();
    this.interfaz.actualizar();
    // Con el último desafío del equipo de 3D (ganado o perdido): confeti, felicitaciones, aparece
    // Martín y te lleva hasta él.
    if (gano !== null && this.estado.equipo().includes(id) && !completosAntes && this.estado.desafiosCompletos() && !this.estado.terminado) {
      this.time.delayedCall(800, () => this.felicitar());
    }
  }

  // Minijuego de frutas (mundo.json → fruitNinja). Como en los desafíos, el mundo se frena mientras dura.
  // Al terminar, el premio (naranja o banana verde) sale del objeto que lo abrió (el canasto).
  async empezarFruitNinja(origen) {
    const config = this.mundo.fruitNinja;
    if (!config) {
      console.warn('No hay "fruitNinja" en mundo.json.');
      return;
    }
    // Antes, un diálogo (por ejemplo, "¡Apurate o perdés!"); mientras tanto terminan de bajar las frutas.
    precargarFruitNinja(config);
    if (config.dialogoAntes && this.dialogo.dialogos[config.dialogoAntes]) {
      const abandonado = await new Promise(r => this.dialogo.abrir({ id: 'fruit-ninja', salirCancela: true, dialogos: [{ id: config.dialogoAntes }] }, (p, a) => r(a)));
      // Salir con la cruz antes de terminar el aviso = no jugar.
      if (abandonado) {
        this.ultimoCierre = performance.now();
        return;
      }
    }
    const r = await this.jugarMinijuego(new FruitNinja(config));
    if (!r.abandonado) this.premioDeMinijuego(r.gano ? config.premioGanar : config.premioPerder, origen);
  }

  // Ping pong (mundo.json → pingPong). Antes pregunta si querés jugar: solo se juega si la
  // respuesta elegida activa el flag "flagJugar" (que después se borra, para la próxima vez).
  async empezarPingPong(origen) {
    const config = this.mundo.pingPong;
    if (!config) {
      console.warn('No hay "pingPong" en mundo.json.');
      return;
    }
    precargarPingPong(config);
    if (config.dialogoAntes && this.dialogo.dialogos[config.dialogoAntes]) {
      if (config.flagJugar) this.estado.activarFlag(config.flagJugar, false);
      await new Promise(r => this.dialogo.abrir({ id: 'ping-pong', salirCancela: true, dialogos: [{ id: config.dialogoAntes }] }, r));
      if (config.flagJugar) {
        const quiere = this.estado.flags[config.flagJugar];
        this.estado.activarFlag(config.flagJugar, false);
        if (!quiere) {
          this.ultimoCierre = performance.now();
          return;
        }
      }
    }
    const r = await this.jugarMinijuego(new PingPong(config));
    if (!r.abandonado) this.premioDeMinijuego(r.gano ? config.premioGanar : config.premioPerder, origen);
  }

  // Corre un minijuego en pantalla completa. Como en los desafíos, el mundo se frena mientras dura;
  // la música de fondo se calla y vuelve de a poco al terminar. Devuelve el resultado del juego.
  async jugarMinijuego(juego) {
    this.desafioActivo = true;
    this.controles.cancelar();
    const volumen = this.mundo.musica.volumen ?? 0.15;
    if (this.musica) this.fundirMusica(volumen, 0, 400, () => this.musica.pause());
    const r = await juego.correr();
    await juego.cerrar();
    if (this.musica) {
      this.musica.resume();
      this.fundirMusica(0, volumen, 2000);
    }
    this.desafioActivo = false;
    this.ultimoCierre = performance.now();
    return r;
  }

  // El premio sale del objeto que abrió el minijuego. Sin imagen, solo el aviso.
  // Con "dialogo", después el personaje principal dice ese diálogo (por ejemplo, lee el vale), sin retrato.
  premioDeMinijuego(premio, origen) {
    if (!premio) return;
    const desde = this.entidades.find(e => e.datos === origen);
    if (premio.imagen && desde) this.time.delayedCall(300, () => this.darPremio(desde, premio));
    else if (premio.texto) this.interfaz.mostrarAviso(premio.texto, premio.segundos ?? 3);
    if (premio.dialogo && this.dialogo.dialogos[premio.dialogo]) {
      const yo = { id: 'jugador', nombre: '', dialogos: [{ id: premio.dialogo }] };
      this.time.delayedCall(premio.imagen ? 2900 : 800, () => {
        if (this.dialogo.abierto) return;
        this.controles.cancelar();
        this.dialogo.abrir(yo, () => { this.ultimoCierre = performance.now(); });
      });
    }
  }

  // Efectos que se pueden poner en las opciones de los diálogos y en los eventos.
  aplicarEfecto(efecto, origen) {
    switch (efecto.tipo) {
      case 'flag':
        this.estado.activarFlag(efecto.nombre, efecto.valor ?? true);
        break;
      case 'quitarFlag':
        this.estado.activarFlag(efecto.nombre, false);
        break;
      case 'contacto':
        if (this.estado.agregarContacto(efecto.id)) {
          const p = this.personajes.find(x => x.id === efecto.id);
          this.interfaz.mostrarAviso(`Nuevo contacto: ${p?.nombre ?? efecto.id}`);
          this.interfaz.actualizar();
        }
        break;
      case 'aviso':
        this.interfaz.mostrarAviso(efecto.texto || '');
        break;
      case 'sonido':
        if (this.cache.audio.exists(efecto.archivo)) this.sound.play(efecto.archivo);
        break;
      case 'dialogo': {
        // "dialogo": uno en particular; "exclamacion": antes le sale un "!" arriba de la cabeza.
        const entidad = this.interactuables.find(e => e.datos.id === efecto.id);
        if (!entidad) break;
        const abrir = () => this.hablar(entidad, efecto.dialogo);
        const seguir = efecto.exclamacion ? () => this.exclamar(entidad, abrir) : abrir;
        if (this.dialogo.abierto) this.dialogoPendiente = seguir;
        else seguir();
        break;
      }
      case 'premio': {
        // Sale del personaje que habla o del objeto tocado, como la palta de los árboles.
        const desde = this.entidades.find(e => e.datos === origen || e.datos.id === origen?.id);
        if (desde) this.darPremio(desde, efecto);
        break;
      }
      case 'aparecer': {
        const entidad = this.entidades.find(e => e.datos.id === efecto.id);
        const desde = this.entidades.find(e => e.datos === origen);
        if (entidad) this.aparecer(entidad, desde, efecto.hablar);
        break;
      }
      case 'fruitNinja':
        this.empezarFruitNinja(origen);
        break;
      case 'pingPong':
        this.empezarPingPong(origen);
        break;
      case 'esconderse':
        if (this.dialogo.abierto) (this.huidasPendientes ??= []).push(efecto);
        else this.esconderse(efecto);
        break;
      case 'huir':
        // Si se eligió en un diálogo, se va cuando el diálogo se cierra.
        if (this.dialogo.abierto) (this.huidasPendientes ??= []).push(efecto);
        else this.huir(efecto);
        break;
      case 'desafio':
        // Si se eligió en un diálogo, empieza cuando el diálogo se cierra.
        this.desafioPendiente = efecto.id;
        if (!this.dialogo.abierto) this.alTerminarDialogo({ tipo: 'evento', datos: {} });
        break;
      case 'final':
        this.estado.terminado = true;
        this.estado.guardar();
        this.finalPendiente = true;
        if (!this.dialogo.abierto) this.alTerminarDialogo({ tipo: 'evento', datos: {} });
        break;
      default:
        console.warn(`Efecto desconocido en "${origen?.id}":`, efecto);
    }
  }

  // Zonas de evento: se disparan al entrar caminando.
  revisarEventos() {
    for (const ev of this.mundo.eventos) {
      if (ev.alTocar) continue; // esas se activan tocándolas (ver tocarZona)
      const dentro = this.pos.x >= ev.x && this.pos.x <= ev.x + ev.ancho &&
        this.pos.y >= ev.y && this.pos.y <= ev.y + ev.alto;
      const estabaDentro = this.dentroDeEvento.has(ev.id);
      if (dentro && !estabaDentro) {
        this.dentroDeEvento.add(ev.id);
        const yaPaso = ev.unaVez && this.estado.flags[`evento:${ev.id}`];
        if (!yaPaso && this.estado.cumple(ev.si, this.personajes)) {
          if (ev.unaVez) this.estado.activarFlag(`evento:${ev.id}`);
          for (const efecto of ev.efectos || []) this.aplicarEfecto(efecto, ev);
        }
      } else if (!dentro && estabaDentro) {
        this.dentroDeEvento.delete(ev.id);
      }
    }
  }

  // Los sonidos de ambiente suenan más fuerte cuanto más cerca estás.
  actualizarVolumenes() {
    for (const { datos, sonido } of this.sonidosAmbiente) {
      const d = Math.hypot(datos.x - this.pos.x, datos.y - this.pos.y);
      const radio = datos.radio || 400;
      sonido.setVolume(Math.max(0, 1 - d / radio) * (datos.volumen ?? 1));
    }
  }

  textoFlotante(texto) {
    const t = this.add.text(this.pos.x, this.pos.y - this.jugador.displayHeight - 10, texto, {
      resolution: this.datos.densidad || 1, fontFamily: '"Pixelify Sans", monospace', fontSize: '24px', color: '#ffffff',
      stroke: '#1b1b2f', strokeThickness: 6,
    }).setOrigin(0.5, 1).setDepth(2e5);
    this.tweens.add({ targets: t, y: t.y - 40, alpha: 0, duration: 1200, delay: 400, onComplete: () => t.destroy() });
  }

  // Objeto que se sacude al tocarlo (un árbol, o uno con efectos "al tocar", como el tacho)
  // en ese punto: el de más adelante, y solo si se tocó una parte dibujada.
  objetoTocableEn(x, y) {
    let mejor = null;
    for (const e of this.entidades) {
      if (e.tipo !== 'objeto' || !(e.copa || e.datos.alTocar?.length)) continue;
      if (!e.visible || !e.sprite.getBounds().contains(x, y)) continue;
      const s = e.sprite;
      const lx = Math.floor((x - s.getTopLeft().x) / s.scaleX);
      const ly = Math.floor((y - s.getTopLeft().y) / s.scaleY);
      if (this.textures.getPixelAlpha(lx, ly, s.texture.key) < 100) continue;
      if (!mejor || e.datos.y > mejor.datos.y) mejor = e;
    }
    return mejor;
  }

  // Sacudón del objeto. Los árboles largan hojitas y a veces un premio (mundo.json → arboles);
  // los objetos con efectos "al tocar" (alTocar, si se cumple alTocarSi) los aplican después.
  // soloVisual: se sacude y larga hojas, pero no aplica los efectos "al tocar".
  sacudir(e, soloVisual = false) {
    const ahora = performance.now();
    if (ahora - (e.ultimaSacudida || 0) < 900) return;
    e.ultimaSacudida = ahora;
    const partes = [e.sprite, e.copa].filter(Boolean);
    this.tweens.killTweensOf(partes);
    partes.forEach(p => p.setAngle(0));
    this.tweens.chain({
      targets: partes,
      tweens: [
        { angle: 1.6, duration: 70 }, { angle: -1.4, duration: 110 }, { angle: 1, duration: 100 },
        { angle: -0.5, duration: 100 }, { angle: 0, duration: 120, ease: 'Sine.easeOut' },
      ],
    });

    if (!soloVisual && e.datos.alTocar?.length && this.estado.cumple(e.datos.alTocarSi, this.personajes)) {
      this.time.delayedCall(450, () => { for (const efecto of e.datos.alTocar) this.aplicarEfecto(efecto, e.datos); });
    }
    if (!e.copa && !e.datos.temblequeo) return;

    const hojas = this.particulasHojas(e, {
      speedX: { min: -70, max: 70 }, speedY: { min: -60, max: 30 }, gravityY: 160,
      scale: { min: 0.8, max: 1.5 }, lifespan: { min: 1300, max: 2300 }, emitting: false,
    });
    hojas.explode(24);
    this.time.delayedCall(2500, () => hojas.destroy());
    if (!e.copa) return;

    const a = this.mundo.arboles;
    if (a?.premio && Math.random() < (a.probabilidad ?? 1 / 3)) {
      const premio = { imagen: a.premio, alto: a.altoPremio, texto: a.textoPremio, sonido: a.sonidoPremio, volumen: a.volumenPremio };
      this.time.delayedCall(250, () => this.darPremio(e, premio));
    }
  }

  // ¿La caja de los pies (rx, ry) cae sobre madera visible del árbol e, por detrás de la base?
  chocaTronco(e, rx, ry) {
    const sx = e.sprite.displayWidth / TRONCO.ancho, sy = e.sprite.displayHeight / TRONCO.alto;
    const pies = ry + PIES.alto, base = e.datos.y;
    if (ry >= base - TRONCO.desde * sy) return false; // delante del árbol o en la colisión del mapa
    for (const [x, alto] of TRONCO.perfil) {
      const x0 = e.datos.x + (x - TRONCO.ancho / 2) * sx, x1 = x0 + TRONCO.franja * sx;
      if (rx < x1 && rx + PIES.ancho > x0 && pies > base - (alto + TRONCO.margen) * sy) return true;
    }
    return false;
  }

  // Hojitas que salen de la parte de arriba del objeto (árboles al sacudirlos, el arbusto de Vanessa).
  particulasHojas(e, config) {
    const d = e.datos, ancho = e.sprite.displayWidth, alto = e.sprite.displayHeight;
    return this.add.particles(0, 0, 'hoja', {
      x: { min: d.x - ancho * 0.38, max: d.x + ancho * 0.38 },
      y: { min: d.y - alto * 0.9, max: d.y - alto * 0.35 },
      rotate: { onEmit: () => Math.random() * 360, onUpdate: (p, k, t, v) => v + 3 },
      alpha: { start: 1, end: 0, ease: 'Quad.easeIn' },
      tint: [0x6fae3a, 0x9bd14a, 0xc6e06a, 0x7fbf45, 0xd9c45a],
      ...config,
    }).setDepth(profundidad('arriba', d.y) + 1);
  }

  // Objeto "llamarAtencion" (el cajón de fruta): cada pocos segundos se sacude levemente, para que
  // se note que se puede tocar. Sin hojas ni efectos. Si es de los "al tocar" con condición (el tacho),
  // solo mientras se pueda tocar: cuando ya salió la comadreja, se queda quieto.
  llamarAtencion(e) {
    const partes = [e.sprite, e.copa].filter(Boolean);
    this.time.addEvent({
      delay: 3000, loop: true,
      callback: () => {
        if (!e.visible || this.tweens.isTweening(e.sprite)) return;
        if (e.datos.alTocarSi && !this.estado.cumple(e.datos.alTocarSi, this.personajes)) return;
        this.tweens.chain({
          targets: partes,
          tweens: [
            { angle: 3, duration: 90 }, { angle: -3, duration: 140 }, { angle: 2, duration: 120 },
            { angle: -1, duration: 110 }, { angle: 0, duration: 130, ease: 'Sine.easeOut' },
          ],
        });
      },
    });
  }

  // Objeto "temblequeo": cada tanto se sacude un poquito, como si alguien se moviera adentro,
  // y larga alguna hojita suelta.
  temblequear(e) {
    const partes = [e.sprite, e.copa].filter(Boolean);
    this.time.addEvent({
      delay: 700, loop: true,
      callback: () => {
        if (!e.visible || Math.random() < 0.3 || this.tweens.isTweening(e.sprite)) return;
        const fuerza = 0.6 + Math.random() * 0.8;
        this.tweens.chain({
          targets: partes,
          tweens: [
            { angle: fuerza, duration: 60 }, { angle: -fuerza, duration: 90 }, { angle: fuerza * 0.6, duration: 80 },
            { angle: -fuerza * 0.3, duration: 80 }, { angle: 0, duration: 90, ease: 'Sine.easeOut' },
          ],
        });
      },
    });
    this.particulasHojas(e, {
      speedX: { min: -35, max: 35 }, speedY: { min: -30, max: 10 }, gravityY: 90,
      scale: { min: 0.6, max: 1.1 }, lifespan: { min: 1200, max: 2000 }, frequency: 600, quantity: 1,
    });
  }

  // Un personaje se mete de un salto en un objeto (efecto.en) y desaparece; al final activa efecto.flag.
  esconderse(efecto) {
    const entidad = this.entidades.find(e => e.datos.id === efecto.id);
    if (!entidad) return;
    const dentro = this.entidades.find(e => e.datos.id === efecto.en);
    const s = entidad.sprite, d = entidad.datos;
    const x1 = dentro ? dentro.datos.x : d.x;
    const y1 = dentro ? dentro.datos.y - dentro.sprite.displayHeight * 0.3 : d.y;
    this.mirarHacia(entidad, x1, d.y);
    entidad.sombra?.setVisible(false);
    this.ocupado = true;
    const salto = { t: 0 };
    this.tweens.add({
      targets: salto, t: 1, duration: 600, ease: 'Sine.easeInOut',
      onUpdate: () => {
        const t = salto.t;
        s.setPosition(d.x + (x1 - d.x) * t, d.y + (y1 - d.y) * t - Math.sin(Math.PI * t) * 140)
          .setAlpha(Math.min(1, (1 - t) * 3));
      },
      onComplete: () => {
        if (efecto.flag) this.estado.activarFlag(efecto.flag);
        this.actualizarVisibilidad();
        s.setPosition(d.x, d.y).setAlpha(1);
        this.mirarAlFrente(entidad);
        this.ocupado = false;
        if (dentro) this.sacudir(dentro, true);
      },
    });
  }

  // Un premio (imagen) salta desde la entidad con un brillo y chispas, suena y avisa (si tiene texto).
  // cfg: { imagen, alto, texto, sonido, volumen }.
  darPremio(e, cfg) {
    const d = e.datos;
    const capa = profundidad('arriba', d.y) + 2;
    // Sube desde la copa, pero sin salirse de lo que se ve en pantalla.
    const x = d.x, desde = d.y - e.sprite.displayHeight * 0.45;
    const hasta = Math.max(desde - 170, this.cameras.main.worldView.y + 130);

    const brillo = this.add.image(x, hasta, 'punto').setTint(0xfff2a8).setBlendMode('ADD').setScale(0).setDepth(capa);
    const premio = this.add.image(x, desde, claveTextura(cfg.imagen, cfg.alto || 110)).setScale(0).setDepth(capa + 1);
    this.tweens.add({ targets: premio, y: hasta, scale: 1, duration: 450, ease: 'Back.easeOut' });
    this.tweens.add({ targets: brillo, scale: 10, duration: 450, ease: 'Back.easeOut' });
    this.tweens.add({ targets: brillo, angle: 360, duration: 2400 });
    this.time.delayedCall(350, () => {
      const chispas = this.add.particles(x, hasta, 'chispa', {
        speed: { min: 220, max: 480 }, angle: { min: 0, max: 360 }, gravityY: 350,
        rotate: { min: 0, max: 360 }, scale: { start: 1.4, end: 0.3 },
        lifespan: { min: 600, max: 1000 }, tint: [0xffd34d, 0xfff2a8, 0x9bd14a, 0xffffff],
        emitting: false,
      }).setDepth(capa + 2);
      chispas.explode(36);
      this.time.delayedCall(1100, () => chispas.destroy());
    });
    // Flota un momento y se va.
    this.tweens.add({ targets: premio, y: hasta - 14, duration: 380, yoyo: true, repeat: 1, delay: 450, ease: 'Sine.easeInOut' });
    this.tweens.add({
      targets: [premio, brillo], alpha: 0, duration: 450, delay: 2000,
      onComplete: () => { premio.destroy(); brillo.destroy(); },
    });
    this.tweens.add({ targets: premio, y: hasta - 90, scale: 0.6, duration: 450, delay: 2000, ease: 'Quad.easeIn' });

    if (cfg.sonido && this.cache.audio.exists(cfg.sonido)) this.sound.play(cfg.sonido, { volume: cfg.volumen ?? 0.5 });
    if (cfg.texto) this.interfaz.mostrarAviso(cfg.texto, cfg.segundos ?? 3);
  }

  // Un "!" salta arriba de la cabeza del personaje; después sigue (por ejemplo, abre su diálogo).
  exclamar(entidad, luego) {
    this.controles.cancelar();
    this.ocupado = true;
    this.mirarHacia(entidad, this.pos.x, this.pos.y);
    const cabeza = entidad.datos.y - entidad.sprite.displayHeight - 12;
    const signo = this.add.text(entidad.datos.x, cabeza, '!', {
      resolution: this.datos.densidad || 1, fontFamily: '"Pixelify Sans", monospace', fontSize: '72px', fontStyle: '600', color: '#ffd34d',
      stroke: '#1b1b2f', strokeThickness: 10,
    }).setOrigin(0.5, 1).setDepth(2e5).setScale(0);
    this.tweens.add({ targets: signo, scale: 1, duration: 260, ease: 'Back.easeOut' });
    this.tweens.add({ targets: signo, y: cabeza - 24, duration: 160, yoyo: true, repeat: 1, delay: 260, ease: 'Sine.easeOut' });
    this.time.delayedCall(950, () => {
      signo.destroy();
      this.ocupado = false;
      luego();
    });
  }

  // Un personaje oculto aparece de un salto desde un objeto (por ejemplo, la comadreja del tacho).
  // La condición "si" del personaje la tiene que dejar visible (un efecto "flag" antes de este).
  aparecer(entidad, desde, hablarDespues) {
    this.actualizarVisibilidad();
    const s = entidad.sprite, d = entidad.datos;
    const x0 = desde ? desde.datos.x : d.x, y0 = desde ? desde.datos.y - desde.sprite.displayHeight * 0.6 : d.y;
    const salto = { t: 0 };
    s.setPosition(x0, y0).setAlpha(0);
    entidad.sombra?.setAlpha(0);
    this.ocupado = true;
    this.tweens.add({
      targets: salto, t: 1, duration: 650, ease: 'Sine.easeInOut',
      onUpdate: () => {
        const t = salto.t;
        s.setPosition(x0 + (d.x - x0) * t, y0 + (d.y - y0) * t - Math.sin(Math.PI * t) * 140).setAlpha(Math.min(1, t * 4));
      },
      onComplete: () => {
        s.setPosition(d.x, d.y);
        entidad.sombra?.setAlpha(1);
        this.ocupado = false;
        if (hablarDespues) this.time.delayedCall(250, () => this.hablar(entidad));
      },
    });
    const humo = this.add.particles(x0, y0, 'punto', {
      speed: { min: 60, max: 180 }, angle: { min: 180, max: 360 }, scale: { start: 1.2, end: 0 },
      alpha: { start: 0.8, end: 0 }, lifespan: 600, tint: 0xd8d2c4, emitting: false,
    }).setDepth(s.depth + 1);
    humo.explode(14);
    this.time.delayedCall(800, () => humo.destroy());
  }

  // Un personaje se va corriendo (lejos del jugador) y desaparece; al final activa efecto.flag.
  huir(efecto) {
    const entidad = this.entidades.find(e => e.datos.id === efecto.id);
    if (!entidad) return;
    const s = entidad.sprite, d = entidad.datos;
    const lado = d.x >= this.pos.x ? 1 : -1;
    this.mirarHacia(entidad, d.x + lado * 100, d.y);
    entidad.sombra?.setVisible(false);
    this.ocupado = true;
    this.tweens.add({ targets: s, y: d.y - 18, duration: 110, yoyo: true, repeat: 4, ease: 'Sine.easeOut' });
    this.tweens.add({
      targets: s, x: d.x + lado * 650, alpha: 0, duration: 1000, ease: 'Quad.easeIn',
      onComplete: () => {
        if (efecto.flag) this.estado.activarFlag(efecto.flag);
        this.actualizarVisibilidad();
        s.setPosition(d.x, d.y).setAlpha(1);
        this.mirarAlFrente(entidad);
        this.ocupado = false;
      },
    });
  }

  // Al ganarle a todo el equipo de 3D: confeti y el diálogo de felicitaciones
  // (mundo.objetivo.dialogoAlCompletar). Si hay un diálogo o desafío en curso, espera a que termine.
  felicitar() {
    this.actualizarVisibilidad();
    const id = this.mundo.objetivo.dialogoAlCompletar;
    if (!id || !this.dialogo.dialogos[id]) {
      this.interfaz.mostrarAviso('¡Desafiaste a todo el equipo! Buscá al invitado especial');
      return;
    }
    if (this.dialogo.abierto || this.desafioActivo) {
      this.time.delayedCall(500, () => this.felicitar());
      return;
    }
    this.controles.cancelar();
    this.celebrar();
    this.dialogo.abrir({ id: 'objetivo', dialogos: [{ id }] }, () => {
      this.ultimoCierre = performance.now();
      this.llevarAlFundador();
    });
  }

  // Con un fundido a negro, deja al jugador parado frente al fundador (mundo.objetivo.fundador),
  // mirándolo, para que no tenga que buscarlo por el estudio.
  llevarAlFundador() {
    this.precargarFestejo();
    const f = this.entidades.find(e => e.datos.id === this.mundo.objetivo?.fundador);
    if (!f) return;
    const { x, y } = f.datos;
    // El primer lugar libre alrededor, a distancia para hablar: primero adelante (abajo) y después
    // girando hacia los costados y atrás.
    const lejos = Math.min(140, (this.mundo.distanciaParaHablar || 170) * 0.85);
    const lugares = [];
    for (const r of [lejos, lejos * 0.75]) {
      for (let g = 0; g <= 180; g += 20) {
        for (const signo of g === 0 || g === 180 ? [1] : [1, -1]) {
          const a = (90 + signo * g) * Math.PI / 180;
          lugares.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r });
        }
      }
    }
    const lugar = lugares.find(p => !this.choca(p.x, p.y));
    if (!lugar) return;
    const cam = this.cameras.main;
    this.ocupado = this.viajando = true;
    this.controles.cancelar();
    // Fundido con una capa negra encima de todo (no depende de la cámara de Phaser).
    const negro = document.createElement('div');
    negro.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;transition:opacity 450ms ease;z-index:60;pointer-events:none';
    document.body.appendChild(negro);
    requestAnimationFrame(() => { negro.style.opacity = '1'; });
    setTimeout(() => {
      this.pos.x = lugar.x;
      this.pos.y = lugar.y;
      const dx = x - lugar.x, dy = y - lugar.y;
      this.direccion = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'izquierda' : 'derecha') : (dy < 0 ? 'espalda' : 'frente');
      this.animarJugador({ x: 0, y: 0 }, false);
      this.ubicarJugador();
      cam.centerOn(this.jugador.x, this.jugador.y);
      negro.style.transition = 'opacity 600ms ease';
      negro.style.opacity = '0';
      setTimeout(() => { negro.remove(); this.ocupado = this.viajando = false; }, 650);
    }, 500);
  }

  // Después de la charla final con el fundador (una sola vez): el GIF de todos bailando con el
  // sonido de victoria (mundo.json → objetivo.festejo: { imagen, sonido }).
  async festejar() {
    const cfg = this.mundo.objetivo?.festejo;
    if (!cfg?.imagen) return;
    this.controles.cancelar();
    const volumen = this.mundo.musica?.volumen ?? 0.15;
    if (this.musica) this.fundirMusica(volumen, 0, 400, () => this.musica.pause());
    let sonido = null;
    if (cfg.sonido) {
      sonido = new Audio(cfg.sonido);
      sonido.volume = cfg.volumen ?? 0.7;
      sonido.play().catch(() => {});
    }
    await this.interfaz.mostrarFestejo(cfg.imagen);
    sonido?.pause();
    if (this.musica) {
      this.musica.resume();
      this.fundirMusica(0, volumen, 2000);
    }
  }

  // Baja el GIF del festejo con tiempo, así aparece al instante cuando llega el momento.
  precargarFestejo() {
    const cfg = this.mundo.objetivo?.festejo;
    if (cfg?.imagen && !this.festejoPrecargado) {
      this.festejoPrecargado = new Image();
      this.festejoPrecargado.src = cfg.imagen;
      if (cfg.sonido) new Audio(cfg.sonido).preload = 'auto';
    }
  }

  celebrar() {
    const vista = this.cameras.main.worldView;
    const confeti = this.add.particles(0, 0, 'chispa', {
      x: { min: vista.x, max: vista.right }, y: vista.y - 20,
      speedY: { min: 150, max: 400 }, speedX: { min: -100, max: 100 },
      rotate: { min: 0, max: 360 }, scale: { min: 0.8, max: 1.8 },
      lifespan: 4000, gravityY: 120, quantity: 4, frequency: 30,
      tint: [0xff5a5a, 0xffd34d, 0x5ad1ff, 0x7dff8a, 0xff8ae2],
    }).setDepth(3e5);
    this.time.delayedCall(2500, () => confeti.stop());
    this.time.delayedCall(7000, () => confeti.destroy());
  }

  // Modo depuración (tecla C o ?debug en la dirección): muestra la colisión y coordenadas.
  alternarDepuracion() {
    if (this.capaColision) {
      this.capaColision.destroy();
      this.capaColision = null;
      this.textoDepuracion.remove();
      this.textoDepuracion = null;
      return;
    }
    if (!this.textures.exists('colision-depuracion')) {
      this.textures.addCanvas('colision-depuracion', this.colision.crearLienzo());
    }
    this.capaColision = this.add.image(0, 0, 'colision-depuracion').setOrigin(0)
      .setScale(CELDA).setAlpha(0.4).setDepth(1.5e5);
    this.textoDepuracion = document.createElement('div');
    this.textoDepuracion.className = 'depuracion';
    document.body.appendChild(this.textoDepuracion);
  }

  actualizarDepuracion() {
    const p = this.input.activePointer;
    const m = this.cameras.main.getWorldPoint(p.x, p.y);
    this.textoDepuracion.textContent =
      `Jugador: ${Math.round(this.pos.x)}, ${Math.round(this.pos.y)}  |  Mouse: ${Math.round(m.x)}, ${Math.round(m.y)}`;
  }
}
