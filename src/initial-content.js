import studioServices from './studio-services.json' with { type: 'json' };

const block = (id, type, fields) => ({ id, type, visible: true, ...fields });
const page = (slug, title, description, blocks) => ({ slug, title, description, visible: true, blocks });
const link = (title, href) => ({ title, href, visible: true });

const catalog = (id, fields = {}) => block(id, 'catalog', {
  eyebrow: 'УСЛУГИ КЛИНИКИ',
  title: 'Направления косметологии',
  text: 'Уход, который учитывает особенности вашей кожи и ваши пожелания.',
  showDirections: 'show',
  ...fields,
});

const about = (id, button = '', href = '') => block(id, 'feature', {
  eyebrow: 'О КЛИНИКЕ',
  title: 'Внимание к вам\nв каждой детали',
  text: 'В Luméa знакомство начинается с разговора. Обсуждаем ваши пожелания, объясняем, как проходит каждая процедура, и вместе выбираем подходящий уход.',
  image: '/media/studio.webp',
  imageAlt: 'Светлый интерьер кабинета косметологии',
  button, href,
});

const contact = (id) => block(id, 'contact', {
  eyebrow: 'ПЕРВЫЙ ВИЗИТ',
  title: 'Начнём с консультации',
  text: 'Расскажите, чего бы вы хотели. Мы ответим на вопросы и предложим удобное время для визита.',
  button: 'Записаться на консультацию',
  href: '#booking',
});

function service(slug, title, description, image, imageAlt, detail, preparation) {
  return {
    slug, title, description, image, imageAlt, price: 'По запросу', duration: '', visible: true,
    blocks: [
      block(`${slug}-intro`, 'feature', {
        eyebrow: 'УСЛУГИ КЛИНИКИ', title, text: detail, image, imageAlt,
        button: 'Записаться на консультацию', href: '#booking',
      }),
      block(`${slug}-preparation`, 'text', { title: 'Перед процедурой', text: preparation }),
      contact(`${slug}-contact`),
    ],
  };
}

export const initialContent = {
  site: {
    brand: 'Luméa',
    tagline: 'КЛИНИКА КОСМЕТОЛОГИИ',
    logo: '',
    headerButton: 'Записаться на приём',
    headerHref: '#booking',
    phone: '', email: '', address: '',
    hours: 'По предварительной записи',
    nav: [link('Главная', '/'), link('Услуги', '/services'), link('О клинике', '/about'), link('Контакты', '/contacts')],
    footer: {
      visible: true,
      summary: 'Клиника косметологии и бережного ухода за кожей.',
      navTitle: 'КЛИНИКА', contactTitle: 'СВЯЗАТЬСЯ',
      links: [link('Услуги', '/services'), link('О клинике', '/about'), link('Контакты', '/contacts')],
      copyright: '', note: '',
    },
    booking: {
      title: 'Записаться на приём',
      text: 'Оставьте имя и телефон. Администратор клиники свяжется с вами, чтобы подобрать время.',
      button: 'Отправить заявку',
      consent: 'Я согласен(на), чтобы клиника использовала моё имя и номер телефона для связи по заявке.',
      privacyLink: '',
      success: 'Заявка отправлена. Администратор клиники свяжется с вами для согласования времени.',
    },
  },
  pages: [
    page('', 'Главная', 'Luméa — клиника косметологии и ухода за кожей.', [
      block('home-hero', 'hero', {
        eyebrow: 'КЛИНИКА КОСМЕТОЛОГИИ LUMÉA',
        title: 'Красота в вашей',
        accent: 'природе.',
        text: 'Современная косметология и бережный уход, подобранный для вас.',
        video: '/media/hero.mp4',
        image: '/media/hero.webp',
        button: 'Записаться на приём',
        href: '#booking',
        secondary: 'Смотреть услуги',
        secondaryHref: '#directions',
        scroll: 'ЛИСТАЙТЕ НИЖЕ',
      }),
      catalog('directions', { button: 'Все услуги', href: '/services' }),
      about('home-about', 'Узнать о клинике', '/about'),
      contact('home-contact'),
    ]),
    page('services', 'Услуги', 'Направления косметологии в клинике Luméa.', [
      block('services-intro', 'intro', { eyebrow: 'LUMÉA', title: 'Услуги клиники', text: 'Выберите направление или начните с консультации, чтобы обсудить подходящие процедуры.' }),
      catalog('services-catalog', { eyebrow: '', title: 'Направления' }),
      contact('services-contact'),
    ]),
    page('about', 'О клинике', 'Знакомство с клиникой косметологии Luméa.', [
      about('about-studio', 'Посмотреть услуги', '/services'),
      block('about-visit', 'text', { title: 'Как проходит первый визит', text: 'На первом визите мы обсудим ваши пожелания и привычный уход. Специалист расскажет о процедурах и поможет составить план с учётом ваших особенностей.' }),
      contact('about-contact'),
    ]),
    page('contacts', 'Контакты', 'Контакты и запись в клинику косметологии Luméa.', [
      contact('contacts-info'),
    ]),
  ],
  serviceCatalogVersion: 1,
  services: [
    service('apparatnaya', 'Аппаратная косметология', 'Процедуры с использованием косметологических аппаратов.', '/media/hardware.webp', 'Аппаратная процедура для лица', 'На консультации специалист оценит состояние кожи и объяснит, какие аппаратные методы подходят для вашей задачи.', 'Расскажите специалисту о недавних процедурах и особенностях вашей кожи. Подготовка зависит от выбранной методики.'),
    service('inektsionnaya', 'Инъекционная косметология', 'Методики, которые подбирает врач на консультации.', '/media/injections.webp', 'Специалист готовится к процедуре', 'На приёме вы обсудите с врачом показания, ограничения и возможные варианты. Решение о процедуре принимается после очной консультации.', 'Сообщите врачу о принимаемых препаратах, аллергиях и предыдущих процедурах.'),
    service('esteticheskaya', 'Эстетическая косметология', 'Очищение, увлажнение и профессиональный уход.', '/media/care.webp', 'Бережный уход за кожей лица', 'Специалист подберёт уход с учётом состояния кожи, её чувствительности и ваших пожеланий.', 'Расскажите, какие средства вы используете дома и на какие ингредиенты кожа реагирует.'),
    ...studioServices,
  ],
};
