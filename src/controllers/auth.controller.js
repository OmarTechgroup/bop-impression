const { Op } = require('sequelize');
const { User } = require('../models');
const schemas = require('../validators/schemas');
const { validate, normalizePhone } = require('../validators/common');
const audit = require('../services/audit.service');
const { safeNext } = require('../middlewares/auth');

const bcrypt = require('bcryptjs');

// Hash factice (même coût que les vrais) : la réponse prend le même temps que l'identifiant existe ou non.
let dummyHashPromise = null;
const dummyHash = () => (dummyHashPromise = dummyHashPromise || User.hashPassword('compte-inexistant'));

const GENERIC_ERROR = 'Identifiant ou mot de passe incorrect.';

function showLogin(req, res) {
  if (req.user) return res.redirect('/');
  return res.render('pages/auth/login', {
    layout: 'layouts/auth',
    pageTitle: 'Connexion',
    values: {},
    errors: {},
    next: safeNext(req.query.next),
  });
}

async function login(req, res) {
  const next = safeNext(req.body.next);
  const renderError = (status, message, values) =>
    res.status(status).render('pages/auth/login', {
      layout: 'layouts/auth',
      pageTitle: 'Connexion',
      values,
      errors: { _form: message },
      next,
    });

  const { data, errors } = validate(schemas.login, req.body);
  if (errors) return renderError(422, 'Saisissez votre identifiant et votre mot de passe.', req.body);

  const identifiant = data.identifiant.trim();
  const user = await User.scope('withPassword').findOne({
    where: { [Op.or]: [{ email: identifiant.toLowerCase() }, { telephone: normalizePhone(identifiant) }] },
  });

  const valid = user ? await user.checkPassword(data.password) : await bcrypt.compare(data.password, await dummyHash());
  if (!user || !valid || !user.actif) {
    await audit.record(req, {
      action: 'auth.login_failed',
      entite: 'User',
      entiteId: user ? user.id : null,
      userId: user ? user.id : null,
      siteId: user ? user.siteId : null,
      apres: { identifiant, motif: user && valid && !user.actif ? 'compte désactivé' : 'identifiants invalides' },
    });
    const message =
      user && valid && !user.actif ? "Ce compte est désactivé. Contactez l'administrateur." : GENERIC_ERROR;
    return renderError(401, message, { identifiant });
  }

  // Nouvelle session à la connexion (protection contre la fixation de session).
  await new Promise((resolve, reject) => req.session.regenerate((err) => (err ? reject(err) : resolve())));
  req.session.userId = user.id;
  await user.update({ lastLoginAt: new Date() });
  req.user = user;
  await audit.record(req, { action: 'auth.login', entite: 'User', entiteId: user.id, siteId: user.siteId });

  return res.redirect(user.mustChangePassword ? '/compte/mot-de-passe' : next);
}

async function logout(req, res) {
  if (req.user) {
    await audit.record(req, { action: 'auth.logout', entite: 'User', entiteId: req.user.id, siteId: req.user.siteId });
  }
  req.session.destroy(() => {
    res.clearCookie('bop.sid');
    res.redirect('/login');
  });
}

function showAccount(req, res) {
  res.render('pages/account/index', { pageTitle: 'Mon compte' });
}

function showPassword(req, res) {
  res.render('pages/account/password', {
    pageTitle: 'Mot de passe',
    errors: {},
    forced: req.user.mustChangePassword,
  });
}

async function changePassword(req, res) {
  const render = (status, errors) =>
    res
      .status(status)
      .render('pages/account/password', { pageTitle: 'Mot de passe', errors, forced: req.user.mustChangePassword });

  const { data, errors } = validate(schemas.passwordChange, req.body);
  if (errors) return render(422, errors);

  const user = await User.scope('withPassword').findByPk(req.user.id);
  if (!(await user.checkPassword(data.current))) return render(422, { current: 'Mot de passe actuel incorrect' });

  await user.update({ passwordHash: await User.hashPassword(data.nouveau), mustChangePassword: false });
  await audit.record(req, { action: 'user.password_changed', entite: 'User', entiteId: user.id, siteId: user.siteId });
  req.flash('success', 'Votre mot de passe a été modifié.');
  return res.redirect('/');
}

module.exports = { showLogin, login, logout, showAccount, showPassword, changePassword };
