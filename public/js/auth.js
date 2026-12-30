const form = document.getElementById('auth');
const altLink = document.getElementById('alt-auth-link');
const nextPage = getSafeNext();

if (altLink && nextPage !== 'index.html') {
  altLink.href = `${altLink.getAttribute('href')}?next=${encodeURIComponent(nextPage)}`;
}

form.onsubmit = async e => {
  e.preventDefault();
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  show('');
  try {
    const payload = Object.fromEntries(new FormData(form));
    const user = await api('auth/' + form.dataset.action, 'POST', payload);
    const saved = { name: user.name };
    if (user.manageUrl) saved.manageUrl = user.manageUrl;
    store.set('user', saved);
    location.href = nextPage;
  } catch (err) {
    show(err.message);
    button.disabled = false;
  }
};
