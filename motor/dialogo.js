// Cuadro de diálogo con retrato y respuestas de opción múltiple.
// Los diálogos vienen de datos/dialogos.json: cada uno tiene nodos con texto y opciones.

const MS_POR_LETRA = 22;

// El cuadro de texto toma desde el principio el alto del texto entero (así no crece mientras se
// escribe letra por letra). Nunca hay scroll: el cuadro crece lo que haga falta.
export function reservarAlto(el, texto) {
  el.style.minHeight = '';
  el.textContent = texto;
  el.style.minHeight = `${el.offsetHeight}px`;
  el.textContent = '';
}

// Si el cuadro (con el texto y las respuestas) no entra en la pantalla, pasa a letra más chica
// ("compacto") hasta que se cierre. Para celulares chicos y textos o respuestas muy largos.
export function achicarSiNoEntra(contenedor, caja) {
  if (contenedor.classList.contains('compacto')) return;
  if (caja.getBoundingClientRect().top < 26) contenedor.classList.add('compacto');
}

export class Dialogo {
  constructor(dialogos, personajes, estado, aplicarEfecto) {
    this.dialogos = dialogos;
    this.personajes = personajes;
    this.estado = estado;
    this.aplicarEfecto = aplicarEfecto;
    this.abierto = false;

    this.el = document.createElement('div');
    this.el.className = 'dialogo oculto';
    this.el.innerHTML = `
      <img class="dialogo-retrato" alt="">
      <div class="dialogo-caja">
        <button class="dialogo-salir" title="Salir de la conversación (Esc)" aria-label="Salir de la conversación">✕</button>
        <div class="dialogo-nombre"></div>
        <div class="dialogo-texto"></div>
        <div class="dialogo-opciones"></div>
      </div>`;
    document.body.appendChild(this.el);
    this.elRetrato = this.el.querySelector('.dialogo-retrato');
    this.elNombre = this.el.querySelector('.dialogo-nombre');
    this.elTexto = this.el.querySelector('.dialogo-texto');
    this.elOpciones = this.el.querySelector('.dialogo-opciones');

    // Tocar el texto mientras se escribe lo completa de una.
    this.el.querySelector('.dialogo-caja').addEventListener('click', e => {
      if (!e.target.closest('button')) this.completarTexto();
    });
    this.el.querySelector('.dialogo-salir').addEventListener('click', e => {
      e.stopPropagation();
      this.salir();
    });
    document.addEventListener('keydown', e => this.alPresionarTecla(e));
  }

  // Abre el primer diálogo del personaje cuya condición se cumpla.
  abrir(personaje, alCerrar) {
    const entrada = (personaje.dialogos || []).find(d => this.estado.cumple(d.si, this.personajes));
    const dialogo = entrada && this.dialogos[entrada.id];
    if (!dialogo) {
      console.warn(`El personaje "${personaje.id}" no tiene un diálogo disponible.`);
      return false;
    }
    this.personaje = personaje;
    this.dialogo = dialogo;
    this.alCerrar = alCerrar;
    this.abierto = true;
    // Cómo estaba la partida al empezar: si se sale con la cruz sin terminar, se vuelve a esto.
    this.foto = JSON.stringify({ contactos: this.estado.contactos, flags: this.estado.flags });

    this.el.classList.remove('oculto', 'compacto');
    this.mostrarNodo(dialogo.inicio);
    return true;
  }

  mostrarNodo(id) {
    const nodo = this.dialogo.nodos[id];
    if (!nodo) {
      console.warn(`No existe el nodo "${id}" en el diálogo.`);
      this.cerrar();
      return;
    }
    this.nodo = nodo;
    // Un nodo "narrador" no es el personaje hablando: sin nombre ni retrato.
    // "nombre" en el nodo: habla otro (por ejemplo, la mascota de quien charla).
    const nombre = nodo.narrador ? '' : nodo.nombre ?? this.personaje.nombre ?? '';
    this.elNombre.textContent = nombre;
    this.elNombre.classList.toggle('oculto', !nombre);
    if (nodo.narrador) this.elRetrato.classList.add('oculto');
    else this.mostrarRetrato(nodo.retrato);
    this.elOpciones.innerHTML = '';
    this.escribir(nodo.texto || '', () => this.mostrarOpciones());
  }

  // Un nodo puede cambiar el retrato (por ejemplo, una cara de decepción).
  // Sin retrato se muestra el sprite agrandado (o la imagen, si es un objeto).
  mostrarRetrato(delNodo) {
    const p = this.personaje;
    const retrato = delNodo || p.retrato;
    const imagen = retrato || p.sprite || p.imagen;
    this.elRetrato.classList.toggle('oculto', !imagen);
    if (imagen && this.elRetrato.getAttribute('src') !== imagen) {
      // Mientras baja la imagen nueva no se ve nada (antes asomaba un momento la de la persona anterior).
      const el = this.elRetrato;
      el.classList.add('retrato-bajando');
      el.src = imagen;
      const mostrar = () => { if (el.getAttribute('src') === imagen) el.classList.remove('retrato-bajando'); };
      if (el.complete) mostrar();
      else {
        el.addEventListener('load', mostrar, { once: true });
        el.addEventListener('error', mostrar, { once: true });
        setTimeout(mostrar, 2000); // por las dudas: nunca queda sin retrato
      }
    }
    this.elRetrato.classList.toggle('retrato-sprite', !retrato);
  }

  // Baja de antemano el retrato de alguien (se llama al acercarse). Una sola vez por imagen.
  precargarRetrato(p) {
    const imagen = p.retrato || p.sprite || p.imagen;
    if (!imagen || this.precargados?.has(imagen)) return;
    (this.precargados ??= new Map()).set(imagen, Object.assign(new Image(), { src: imagen }));
  }

  escribir(texto, alTerminar) {
    clearInterval(this.intervalo);
    this.textoCompleto = texto;
    this.alTerminarTexto = alTerminar;
    reservarAlto(this.elTexto, texto);
    let n = 0;
    this.intervalo = setInterval(() => {
      n++;
      this.elTexto.textContent = texto.slice(0, n);
      if (n >= texto.length) this.completarTexto();
    }, MS_POR_LETRA);
  }

  completarTexto() {
    if (!this.alTerminarTexto) return;
    clearInterval(this.intervalo);
    this.elTexto.textContent = this.textoCompleto;
    const fn = this.alTerminarTexto;
    this.alTerminarTexto = null;
    fn();
  }

  opcionesDelNodo() {
    const nodo = this.nodo;
    const opciones = (nodo.opciones || []).filter(o => this.estado.cumple(o.si, this.personajes));
    if (opciones.length) return opciones;
    // Nodo sin opciones: un botón para seguir o para cerrar.
    return nodo.siguiente ? [{ texto: 'Continuar', ir: nodo.siguiente }] : [{ texto: 'Cerrar' }];
  }

  mostrarOpciones() {
    this.opciones = this.opcionesDelNodo();
    this.elOpciones.innerHTML = '';
    this.opciones.forEach((op, i) => {
      const b = document.createElement('button');
      b.className = 'dialogo-opcion';
      b.innerHTML = `<span class="tecla">${i + 1}</span>`;
      b.append(op.texto);
      b.addEventListener('click', () => this.elegir(op));
      this.elOpciones.appendChild(b);
    });
    achicarSiNoEntra(this.el, this.el.querySelector('.dialogo-caja'));
  }

  elegir(op) {
    for (const efecto of op.efectos || []) this.aplicarEfecto(efecto, this.personaje);
    if (!this.abierto) return; // un efecto pudo cerrar el diálogo
    if (op.ir) this.mostrarNodo(op.ir);
    else this.cerrar();
  }

  // abandonado: se salió con la cruz sin terminar. Todo vuelve a como estaba al empezar la charla
  // (la próxima vez empieza de nuevo) y quien la abrió se entera para no seguir con lo de después.
  cerrar(abandonado = false) {
    clearInterval(this.intervalo);
    this.alTerminarTexto = null;
    this.abierto = false;
    this.el.classList.add('oculto');
    if (abandonado && this.foto) {
      Object.assign(this.estado, JSON.parse(this.foto));
      this.estado.guardar();
    }
    this.foto = null;
    const fn = this.alCerrar;
    this.alCerrar = null;
    fn?.(this.personaje, abandonado);
  }

  // La cruz. En la última parte de la charla (no queda nada después) cuenta como terminada:
  // si hay una sola respuesta posible se elige (con sus efectos, por ejemplo un regalo); si hay
  // varias (como "¿Quisieras desafiar…? Sí / No"), se cierra sin elegir. Antes de eso, la charla
  // se abandona y la próxima vez empieza de nuevo.
  salir() {
    if (!this.abierto) return;
    // Avisos antes de un minijuego: la cruz siempre es "no jugar".
    if (this.personaje?.salirCancela) return this.cerrar(true);
    const nodo = this.nodo;
    const posibles = (nodo.opciones || []).filter(o => this.estado.cumple(o.si, this.personajes));
    const ultima = !nodo.siguiente && posibles.every(o => !o.ir);
    if (!ultima) return this.cerrar(true);
    if (posibles.length === 1) {
      this.completarTexto();
      this.elegir(posibles[0]);
      return;
    }
    // Con varias respuestas se aplica solo lo que tienen en común todas (por ejemplo, la marca de
    // "ya te saludó" que llevan tanto el Sí como el No), pero no lo propio de una (empezar el desafío).
    const claves = op => (op.efectos || []).map(ef => JSON.stringify(ef));
    const comunes = posibles.length ? claves(posibles[0]).filter(k => posibles.every(op => claves(op).includes(k))) : [];
    for (const k of comunes) this.aplicarEfecto(JSON.parse(k), this.personaje);
    if (this.abierto) this.cerrar();
  }

  alPresionarTecla(e) {
    if (!this.abierto) return;
    if (e.key === 'Escape') { e.preventDefault(); this.salir(); return; }
    e.preventDefault(); // evita que Enter/Espacio también "clickeen" el botón con foco
    if (this.alTerminarTexto) {
      if (e.key === 'Enter' || e.key === ' ') this.completarTexto();
      return;
    }
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= this.opciones.length) this.elegir(this.opciones[n - 1]);
    else if ((e.key === 'Enter' || e.key === ' ') && this.opciones.length === 1) this.elegir(this.opciones[0]);
  }
}
