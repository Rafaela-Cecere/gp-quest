// Minimapa: botón abajo a la derecha que abre el mapa del estudio a pantalla completa,
// con un puntito donde está el personaje (por si te perdés). Se cierra con la cruz o Escape.
// También el tutorial de la primera vez: unos carteles que enseñan a usar el mapa.
// Se configura en datos/mundo.json → "minimapa": { "imagen", "tutorial": [..., texto del mapa, despedida] }.
// La imagen tiene que ser el mapa entero, con las mismas proporciones que el mapa del juego.

const ANIMACION = 350; // tiene que coincidir con la transición de .minimapa en estilos.css
const pausa = ms => new Promise(r => setTimeout(r, ms));

const TUTORIAL = [
  'El estudio es muy grande, así que si te perdés podés tocar el mapa abajo a la derecha para encontrar tu camino.',
  '¡Bienvenido y a divertirse!',
];

export class Minimapa {
  // medidas: { ancho, alto } del mapa del juego. donde(): { x, y } del personaje.
  constructor(config, medidas, donde) {
    this.config = config;
    this.medidas = medidas;
    this.donde = donde;
    this.abierto = false;

    this.boton = document.createElement('button');
    this.boton.className = 'minimapa-boton';
    this.boton.title = 'Mapa';
    this.boton.setAttribute('aria-label', 'Mapa');
    this.boton.innerHTML = `
      <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">
        <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>
      </svg>`;
    document.body.appendChild(this.boton);

    this.el = document.createElement('div');
    this.el.className = 'minimapa oculto';
    this.el.innerHTML = `
      <div class="minimapa-marco">
        <div class="minimapa-contenido">
          <img class="minimapa-imagen" alt="Mapa del estudio" draggable="false">
        </div>
        <!-- Fuera de lo que se agranda: con zoom, el puntito sigue al mapa pero no cambia de tamaño. -->
        <div class="minimapa-punto"><span class="minimapa-aca">Estás acá</span></div>
      </div>
      <button class="minimapa-cerrar" type="button" aria-label="Cerrar">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round">
          <path d="M6 6l12 12M18 6L6 18"/>
        </svg>
      </button>`;
    document.body.appendChild(this.el);
    this.marco = this.el.querySelector('.minimapa-marco');
    this.punto = this.el.querySelector('.minimapa-punto');
    // Mismas proporciones que el mapa: el puntito se ubica en porcentaje.
    this.marco.style.aspectRatio = `${medidas.ancho} / ${medidas.alto}`;
    this.el.style.setProperty('--proporcion', medidas.ancho / medidas.alto);

    this.prepararZoom();
    this.boton.addEventListener('click', () => this.abrir());
    this.el.querySelector('.minimapa-cerrar').addEventListener('click', () => this.cerrar());
    // Tocar afuera del mapa (en lo oscuro) también lo cierra.
    // Con pointerdown/pointerup y no "click": en algunos celulares (iPhone) el click no llega a un
    // fondo que no es un botón. Tiene que empezar y terminar en lo oscuro (no al soltar un pellizco).
    let tocoAfuera = false;
    this.el.addEventListener('pointerdown', e => { tocoAfuera = e.target === this.el; });
    this.el.addEventListener('pointerup', e => {
      if (tocoAfuera && e.target === this.el && this.abierto) this.cerrar();
      tocoAfuera = false;
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && this.abierto) this.cerrar(); });
  }

  // Zoom momentáneo: mientras se pellizca con dos dedos (celular) o se mantiene apretado el mouse
  // (PC), el mapa se agranda; al soltar, vuelve solo a su tamaño.
  prepararZoom() {
    const contenido = this.el.querySelector('.minimapa-contenido');
    const dedos = new Map(); // pointerId → { x, y } relativo al marco
    let gesto = null;
    const ZOOM_MAX = 4, ZOOM_MOUSE = 2.5;

    const relativo = e => {
      const r = this.marco.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
    };
    const aplicar = (s, tx, ty, w, h) => {
      // Que el mapa siempre cubra el marco (no se ve el borde de afuera).
      tx = Math.min(0, Math.max(w - w * s, tx));
      ty = Math.min(0, Math.max(h - h * s, ty));
      contenido.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
      // El puntito va donde quedó su lugar del mapa (misma cuenta que el transform de arriba).
      this.punto.style.left = `${tx + this.fx * w * s}px`;
      this.punto.style.top = `${ty + this.fy * h * s}px`;
    };
    const suave = si => [contenido, this.punto].forEach(el => el.classList.toggle('volviendo', si));
    const volver = () => {
      gesto = null;
      suave(true);
      contenido.style.transform = '';
      this.ubicarEnReposo();
    };
    const promedio = () => {
      const ps = [...dedos.values()];
      return {
        x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2,
        d: Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) || 1,
      };
    };

    this.marco.addEventListener('pointerdown', e => {
      const p = relativo(e);
      dedos.set(e.pointerId, p);
      try { this.marco.setPointerCapture(e.pointerId); } catch { /* algunos navegadores no lo permiten */ }
      suave(false);
      if (e.pointerType === 'mouse') {
        gesto = { tipo: 'mouse' };
        suave(true); // con el mouse, el acercamiento también es suave
        aplicar(ZOOM_MOUSE, p.x * (1 - ZOOM_MOUSE), p.y * (1 - ZOOM_MOUSE), p.w, p.h);
      } else if (dedos.size === 2) {
        const m = promedio();
        gesto = { tipo: 'pellizco', x0: m.x, y0: m.y, d0: m.d };
      }
    });
    this.marco.addEventListener('pointermove', e => {
      if (!dedos.has(e.pointerId)) return;
      const p = relativo(e);
      dedos.set(e.pointerId, p);
      if (gesto?.tipo === 'mouse') {
        aplicar(ZOOM_MOUSE, p.x * (1 - ZOOM_MOUSE), p.y * (1 - ZOOM_MOUSE), p.w, p.h);
      } else if (gesto?.tipo === 'pellizco' && dedos.size >= 2) {
        const m = promedio();
        const s = Math.min(ZOOM_MAX, Math.max(1, m.d / gesto.d0));
        // El punto del mapa que estaba entre los dedos al empezar queda entre los dedos.
        aplicar(s, m.x - gesto.x0 * s, m.y - gesto.y0 * s, p.w, p.h);
      }
    });
    const soltar = e => {
      if (!dedos.delete(e.pointerId)) return;
      if (gesto && (gesto.tipo === 'mouse' || dedos.size < 2)) volver();
    };
    this.marco.addEventListener('pointerup', soltar);
    this.marco.addEventListener('pointercancel', soltar);
    this.marco.addEventListener('lostpointercapture', soltar);
  }

  // Baja la imagen por detrás (no hace falta para empezar a jugar).
  precargar() {
    const img = this.el.querySelector('.minimapa-imagen');
    if (!img.getAttribute('src')) img.src = this.config.imagen;
  }

  ubicarPunto() {
    const { x, y } = this.donde();
    this.fx = Math.max(0, Math.min(1, x / this.medidas.ancho));
    this.fy = Math.max(0, Math.min(1, y / this.medidas.alto));
    this.ubicarEnReposo();
  }

  // Sin zoom: en porcentaje del marco.
  ubicarEnReposo() {
    this.punto.style.left = `${this.fx * 100}%`;
    this.punto.style.top = `${this.fy * 100}%`;
  }

  async abrir() {
    if (this.abierto) return;
    this.precargar();
    this.ubicarPunto();
    this.abierto = true;
    this.el.classList.remove('oculto', 'visible');
    void this.el.offsetWidth; // reinicia la animación
    this.el.classList.add('visible');
    this.alAbrir?.();
  }

  async cerrar() {
    if (!this.abierto) return;
    this.el.classList.remove('visible');
    await pausa(ANIMACION);
    this.el.classList.add('oculto');
    this.abierto = false;
    this.alCerrar?.();
  }

  // Un cartel en el medio de la pantalla. Con boton, espera a que lo toquen; si no, solo lo muestra.
  cartel(texto, boton) {
    const el = document.createElement('div');
    el.className = 'tutorial';
    el.innerHTML = `<div class="tutorial-caja"><p class="tutorial-texto"></p></div>`;
    el.querySelector('.tutorial-texto').textContent = texto;
    let listo = Promise.resolve();
    if (boton) {
      const b = document.createElement('button');
      b.className = 'boton tutorial-boton';
      b.textContent = boton;
      el.querySelector('.tutorial-caja').appendChild(b);
      listo = new Promise(r => b.addEventListener('click', r, { once: true }));
    }
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('visible'));
    const sacar = async () => { el.classList.remove('visible'); await pausa(300); el.remove(); };
    return { el, listo, sacar };
  }

  // Tutorial de la primera vez. Termina cuando la persona abrió y cerró el mapa.
  async tutorial() {
    // El anteúltimo texto es el del mapa y el último el de despedida; si hay más, van antes, de a uno.
    const textos = this.config.tutorial?.length >= 2 ? this.config.tutorial : TUTORIAL;
    const antes = textos.slice(0, -2), [textoMapa, textoFinal] = textos.slice(-2);
    this.enTutorial = true;
    this.precargar();
    let c;
    for (const texto of antes) {
      c = this.cartel(texto, 'Siguiente');
      await c.listo;
      await c.sacar();
    }

    // El cartel del mapa: el botón resaltado. Se sigue abriendo el mapa (y cerrándolo después)
    // o tocando en cualquier otro lado de la pantalla, para quien no se da cuenta del botón.
    c = this.cartel(textoMapa);
    c.el.classList.add('tutorial-mapa');
    this.boton.classList.add('resaltado');
    const abrio = await new Promise(r => {
      this.alAbrir = () => r(true);
      c.el.addEventListener('pointerup', () => r(false), { once: true });
    });
    this.alAbrir = null;
    this.boton.classList.remove('resaltado');
    c.sacar();
    if (abrio) {
      await new Promise(r => { this.alCerrar = r; });
      this.alCerrar = null;
    }

    c = this.cartel(textoFinal, '¡Vamos!');
    await c.listo;
    await c.sacar();
    this.enTutorial = false;
  }
}
