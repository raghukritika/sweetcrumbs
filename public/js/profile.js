const profileForm = document.getElementById('profile');
const passwordForm = document.getElementById('password-form');

api('profile')
  .then(user => {
    profileForm.elements.name.value = user.name || '';
    profileForm.elements.email.value = user.email || '';
    profileForm.elements.address.value = user.address || '';
    const saved = { name: user.name };
    if (user.manageUrl) saved.manageUrl = user.manageUrl;
    store.set('user', saved);
    drawNav();
  })
  .catch(e => show(e.message));

profileForm.onsubmit = async e => {
  e.preventDefault();
  const button = profileForm.querySelector('button[type="submit"]');
  button.disabled = true;
  show('');
  try {
    const user = await api('profile', 'PUT', Object.fromEntries(new FormData(profileForm)));
    const saved = { name: user.name };
    if (user.manageUrl) saved.manageUrl = user.manageUrl;
    store.set('user', saved);
    drawNav();
    show('Profile changes saved.', 'success');
  } catch (err) {
    show(err.message);
  } finally {
    button.disabled = false;
  }
};

passwordForm.onsubmit = async e => {
  e.preventDefault();
  const button = passwordForm.querySelector('button[type="submit"]');
  button.disabled = true;
  show('');
  try {
    await api('profile/password', 'PUT', Object.fromEntries(new FormData(passwordForm)));
    passwordForm.reset();
    show('Password updated successfully.', 'success');
  } catch (err) {
    show(err.message);
  } finally {
    button.disabled = false;
  }
};
