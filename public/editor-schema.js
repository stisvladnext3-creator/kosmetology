const label = (key, title, type = 'text') => ({ key, title, type });
const copy = [
  label('eyebrow', 'Надзаголовок'),
  label('title', 'Заголовок'),
  label('text', 'Текст', 'textarea'),
];
const action = [label('button', 'Текст кнопки'), label('href', 'Ссылка кнопки', 'link')];

export const blockTypes = {
  hero: {
    title: 'Полноэкранное видео',
    fields: [
      ...copy, label('accent', 'Вторая строка заголовка курсивом'),
      label('video', 'Видео', 'video'), label('image', 'Обложка видео', 'image'),
      ...action, label('secondary', 'Текст второй кнопки'), label('secondaryHref', 'Ссылка второй кнопки', 'link'),
      label('scroll', 'Подпись прокрутки'),
    ],
  },
  intro: { title: 'Вступление', fields: [...copy, ...action] },
  catalog: {
    title: 'Каталог услуг',
    fields: [
      ...copy,
      ...action,
      {
        ...label('showDirections', 'Показывать карточки направлений', 'choice'),
        defaultValue: 'show',
        options: { show: 'Показывать', hide: 'Скрыть' },
      },
    ],
  },
  feature: { title: 'Текст и фото', fields: [...copy, label('image', 'Фото', 'image'), label('imageAlt', 'Описание фото'), ...action] },
  text: { title: 'Текстовый блок', fields: copy },
  contact: { title: 'Контакты и запись', fields: [...copy, ...action] },
};

export const brandingDefaults = {
  wordmarkMode: 'text',
  logoWidth: '44',
  wordmarkWidth: '160',
  brandGap: '12',
};

const pixelOptions = (key, title, sizes) => ({
  ...label(key, title, 'select'),
  defaultValue: brandingDefaults[key],
  options: Object.fromEntries(sizes.map((size) => [size, `${size} пикс.`])),
});

export const identityFields = [
  label('brand', 'Название клиники'),
  label('tagline', 'Подпись к логотипу'),
  label('logo', 'Изображение логотипа', 'image'),
  pixelOptions('logoWidth', 'Размер логотипа', [28, 36, 44, 52, 64, 76]),
  {
    ...label('wordmarkMode', 'Вид надписи', 'choice'),
    defaultValue: brandingDefaults.wordmarkMode,
    options: { text: 'Текст', image: 'Фото' },
  },
  {
    ...label('wordmark', 'Изображение надписи', 'image'),
    hint: 'До загрузки изображения показывается название клиники.',
  },
  pixelOptions('wordmarkWidth', 'Размер надписи', [104, 128, 160, 184, 208, 232]),
  pixelOptions('brandGap', 'Отступ между логотипом и надписью', [0, 4, 8, 12, 16, 20, 24, 32, 40]),
  label('headerButton', 'Текст кнопки в шапке'),
  label('headerHref', 'Ссылка кнопки в шапке', 'link'),
];

export const contactFields = [
  { ...label('phone', 'Телефон'), placeholder: '+7 (___) ___-__-__' },
  { ...label('telegram', 'Ссылка на Telegram', 'external'), placeholder: 'https://t.me/имя' },
  { ...label('whatsapp', 'Ссылка на WhatsApp', 'external'), placeholder: 'https://wa.me/номер' },
  label('email', 'Электронная почта'),
  label('address', 'Адрес'),
  label('hours', 'Режим работы'),
];

export const siteFields = [...identityFields, ...contactFields];

export const footerFields = [
  label('summary', 'Текст о клинике', 'textarea'),
  label('navTitle', 'Заголовок меню'),
  label('contactTitle', 'Заголовок контактов'),
  label('copyright', 'Подпись об авторских правах'),
  label('note', 'Нижняя подпись', 'textarea'),
];

export const defaultFloatingButton = 'Записаться';

export const onlineBookingFields = [
  { ...label('url', 'Ссылка на онлайн-запись в YCLIENTS', 'external'), placeholder: 'https://…yclients.com/' },
  { ...label('floatingButton', 'Текст плавающей кнопки на главной'), defaultValue: defaultFloatingButton, hint: 'Оставьте поле пустым, чтобы скрыть кнопку.' },
];

export const feedbackFields = [
  label('title', 'Заголовок формы'),
  label('text', 'Текст формы', 'textarea'),
  label('button', 'Текст кнопки отправки'),
  label('consent', 'Текст согласия', 'textarea'),
  label('privacyLink', 'Ссылка на политику конфиденциальности', 'link'),
  label('success', 'Сообщение после отправки', 'textarea'),
];

export const bookingFields = [...onlineBookingFields, ...feedbackFields];

export const pageFields = [
  label('title', 'Название страницы'),
  label('slug', 'Адрес страницы'),
  label('description', 'Описание для поиска', 'textarea'),
];

export const serviceFields = [
  label('title', 'Название услуги'),
  label('category', 'Категория'),
  label('slug', 'Адрес услуги'),
  label('description', 'Краткое описание', 'textarea'),
  label('image', 'Фото карточки', 'image'),
  label('imageAlt', 'Описание фото'),
  label('price', 'Цена или пометка о стоимости'),
  label('duration', 'Продолжительность'),
];

export const maxServices = 2000;
export const directionSlugs = ['apparatnaya', 'inektsionnaya', 'esteticheskaya'];

export const navFields = [label('title', 'Название ссылки'), label('href', 'Адрес ссылки', 'link')];
