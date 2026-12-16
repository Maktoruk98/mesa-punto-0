// Lo último del registro, unos segundos bajo la cabecera. Lo usan La Mesa y la cabina.
const $ = (id) => document.getElementById(id);

export function seguirUltimo(visible = () => true) {
  // Lo último que ha pasado se enseña unos segundos y se retira; el resto está en Historial.
  let primero = true, retirar = null;
  new MutationObserver(() => {
    const li = $("m-registro").querySelector("li");
    const ult = $("m-ultimo");
    if (!li || li.classList.contains("suave")) { primero = false; return; }
    if (li.innerHTML === ult.dataset.ultimo) return;
    ult.dataset.ultimo = li.innerHTML;
    if (primero) { primero = false; return; }
    if ("dados" in li.dataset) return; // las tiradas las enseña el visor, y aquí se adelantaría el resultado
    const copia = li.cloneNode(true);
    copia.querySelector(".mono")?.remove();
    ult.innerHTML = copia.innerHTML;
    ult.classList.toggle("oculto", !visible());
    clearTimeout(retirar);
    retirar = setTimeout(() => ult.classList.add("oculto"), 8000);
  }).observe($("m-registro"), { childList: true });
}
