const menu = document.querySelector('.menu-toggle');
const nav = document.querySelector('#site-navigation');
const dialog = document.querySelector('#feedback');

function setMenu(open) {
  if (!menu || !nav) return;
  menu.setAttribute('aria-expanded', String(open));
  menu.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
  nav.classList.toggle('is-open', open);
}

menu?.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') === 'false'));
nav?.addEventListener('click', (event) => {
  if (event.target.closest('a')) setMenu(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menu?.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menu.focus();
  }
});

for (const hero of document.querySelectorAll('.hero')) {
  const video = hero.querySelector('video');
  const toggle = hero.querySelector('[data-video-toggle]');
  if (!video || !toggle) continue;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');

  function syncPlaying() {
    const playing = !video.paused && !video.ended;
    toggle.dataset.playing = String(playing);
    toggle.setAttribute('aria-label', playing ? 'Поставить видео на паузу' : 'Воспроизвести видео');
  }

  async function play() {
    if (!video.hasAttribute('src')) video.src = video.dataset.src;
    video.muted = true;
    try {
      await video.play();
    } catch {
      syncPlaying();
    }
  }

  video.addEventListener('playing', () => {
    hero.classList.add('has-video');
    syncPlaying();
  });
  video.addEventListener('pause', syncPlaying);
  video.addEventListener('error', () => {
    hero.classList.remove('has-video');
    toggle.hidden = true;
  });
  toggle.addEventListener('click', () => video.paused ? play() : video.pause());
  motion.addEventListener('change', (event) => {
    if (event.matches) video.pause();
  });
  if (!motion.matches) play();
}

if (dialog) {
  const form = dialog.querySelector('form');
  const message = dialog.querySelector('.booking-message');
  const submit = form.querySelector('[type="submit"]');
  document.addEventListener('click', (event) => {
    if (!event.target.closest('a[href="#feedback"]')) return;
    event.preventDefault();
    if (!dialog.open) dialog.showModal();
  });
  if (location.hash === '#feedback') dialog.showModal();
  if (location.hash === '#booking') location.replace('/booking');
  dialog.querySelector('[data-close-booking]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (location.hash === '#feedback') history.replaceState(null, '', location.pathname + location.search);
    if (form.hidden) {
      form.hidden = false;
      message.textContent = '';
    }
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    message.textContent = '';
    try {
      const response = await fetch('/booking', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams(new FormData(form)),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      form.reset();
      form.hidden = true;
      message.textContent = result.message;
      message.focus();
    } catch (error) {
      message.textContent = error instanceof TypeError ? 'Проверьте подключение и попробуйте ещё раз.' : error.message;
    } finally {
      submit.disabled = false;
    }
  });
}
