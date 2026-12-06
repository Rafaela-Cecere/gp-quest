// Pantalla de carga: el bondi andando (los mismos cuadros que la intro) y abajo "Cargando…"
// con una barra. Queda debajo del aviso de girar y de la intro: se ve cuando ellos terminan
// y el juego todavía no está listo. La barra sigue lo que de verdad falta cargar, pero además
// avanza solita de a poco, para que nunca parezca trabada.

const PESOS = { colision: 0.3, imagenes: 0.5, juego: 0.2 }; // cuánto de la barra es cada etapa
const FUNDIDO = 600;

const pausa = ms => new Promise(r => setTimeout(r, ms));

export class PantallaCarga {
  constructor(config = {}) {
    this.avances = {};
    this.real = 0;      // lo que de verdad está cargado (0 a 1)
    this.estimado = 0;  // lo real más un empujoncito, para que no se vea quieta
    this.mostrado = 0;  // lo que muestra la barra (va hacia el estimado, suave)
    this.terminada = false;
    this.listo = new Promise(r => { this.avisarListo = r; });

    this.el = document.createElement('div');
    this.el.className = 'carga';
    this.el.innerHTML = `
      <div class="carga-animacion"></div>
      <div class="carga-pie">
        <div class="carga-texto">Cargando…</div>
        <div class="carga-barra"><div class="carga-relleno"></div></div>
      </div>`;
    this.elRelleno = this.el.querySelector('.carga-relleno');

    const cuadros = config.cuadros || [];
    if (cuadros.length) {
      const contenedor = this.el.querySelector('.carga-animacion');
      const img = document.createElement('img');
      img.src = cuadros[0];
      img.alt = '';
      contenedor.appendChild(img);
      let i = 0;
      this.reloj = setInterval(() => { i = (i + 1) % cuadros.length; img.src = cuadros[i]; }, 1000 / (config.cuadrosPorSegundo || 8));
      if (!config.sinTemblor) contenedor.classList.add('intro-temblor');
    }
    document.body.appendChild(this.el);

    let antes = performance.now();
    const animar = ahora => {
      const dt = Math.min(0.1, (ahora - antes) / 1000);
      antes = ahora;
      if (!this.terminada) {
        // Empujoncito: sube despacio sola, pero sin adelantarse mucho a lo real ni llegar al final.
        this.estimado = Math.min(0.96, Math.max(this.estimado + dt * 0.02, this.real), this.real + 0.15);
      }
      this.mostrado += (this.estimado - this.mostrado) * Math.min(1, dt * (this.terminada ? 10 : 3));
      this.elRelleno.style.width = `${(this.mostrado * 100).toFixed(1)}%`;
      if (this.el.isConnected) this.cuadro = requestAnimationFrame(animar);
    };
    this.cuadro = requestAnimationFrame(animar);
  }

  // Avance de una etapa ("colision", "imagenes", "juego"), de 0 a 1.
  avance(etapa, fraccion) {
    this.avances[etapa] = Math.max(this.avances[etapa] || 0, Math.min(1, fraccion));
    this.real = Object.entries(PESOS).reduce((suma, [k, peso]) => suma + peso * (this.avances[k] || 0), 0);
  }

  // Todo cargado: la barra se llena y la pantalla se va.
  async terminar() {
    if (this.terminada) return;
    this.terminada = true;
    this.estimado = 1;
    this.el.querySelector('.carga-texto').textContent = '¡Listo!';
    await pausa(350);
    this.avisarListo();
    this.el.classList.add('saliendo');
    await pausa(FUNDIDO);
    clearInterval(this.reloj);
    cancelAnimationFrame(this.cuadro);
    this.el.remove();
  }
}
