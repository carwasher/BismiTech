const pages = Array.from(document.querySelectorAll('.wiki-page'));
const navLinks = Array.from(document.querySelectorAll('[data-nav-link]'));
const breadcrumb = document.querySelector('[data-breadcrumb]');
const search = document.querySelector('[data-search]');
const mobileToggle = document.querySelector('[data-mobile-toggle]');

function pageTitle(page) {
  return page?.querySelector('h1')?.textContent?.trim() || 'Раздел';
}

function showPage(id) {
  const target = pages.find(page => page.id === id) || pages[0];
  pages.forEach(page => {
    page.classList.toggle('is-visible', page === target);
  });
  navLinks.forEach(link => {
    const isActive = link.getAttribute('href') === `#${target.id}`;
    link.classList.toggle('is-active', isActive);
  });
  if (breadcrumb) {
    breadcrumb.textContent = `Wiki / ${pageTitle(target)}`;
  }
  document.body.classList.remove('nav-open');
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function route() {
  showPage((window.location.hash || '#start').slice(1));
}

function filterNav(value) {
  const query = value.trim().toLowerCase();
  navLinks.forEach(link => {
    const text = link.textContent.toLowerCase();
    link.hidden = query.length > 0 && !text.includes(query);
  });
}

window.addEventListener('hashchange', route);
search?.addEventListener('input', event => filterNav(event.target.value));
mobileToggle?.addEventListener('click', () => document.body.classList.toggle('nav-open'));

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    document.body.classList.remove('nav-open');
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    search?.focus();
  }
});

document.querySelectorAll('[data-print]').forEach(button => {
  button.addEventListener('click', () => window.print());
});

route();
