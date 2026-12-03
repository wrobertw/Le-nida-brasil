// Leonida Brasil — base inicial. Não contém coordenadas ou locais fictícios.
const map = L.map('map', { zoomControl: true, scrollWheelZoom: true }).setView([0, 0], 2);
// Camada neutra de referência; será substituída por uma base de Leonida com licença adequada.
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);

const keys = ['mapa', 'historia', '100', 'g'];
const boxes = [...document.querySelectorAll('[data-progress]')];
function loadProgress() {
  const saved = JSON.parse(localStorage.getItem('leonida-brasil-progress') || '{}');
  boxes.forEach(box => box.checked = Boolean(saved[box.dataset.progress]));
  updateProgress();
}
function updateProgress() {
  const saved = {};
  boxes.forEach(box => saved[box.dataset.progress] = box.checked);
  localStorage.setItem('leonida-brasil-progress', JSON.stringify(saved));
  const done = boxes.filter(box => box.checked).length;
  const percent = Math.round(done / boxes.length * 100);
  document.getElementById('doneCount').textContent = done;
  document.getElementById('percent').textContent = `${percent}%`;
  document.getElementById('progressBar').style.width = `${percent}%`;
}
boxes.forEach(box => box.addEventListener('change', updateProgress));
loadProgress();

const spoilerToggle = document.getElementById('spoilerToggle');
spoilerToggle.addEventListener('click', () => {
  const active = spoilerToggle.getAttribute('aria-pressed') !== 'true';
  spoilerToggle.setAttribute('aria-pressed', String(active));
  spoilerToggle.textContent = active ? 'Spoilers: revelar' : 'Spoilers: ocultos';
  document.body.classList.toggle('spoilers-hidden', !active);
});
