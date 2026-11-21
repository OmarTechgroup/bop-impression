/** Messages « flash » (affichés une seule fois, après une redirection). */
function flash(req, res, next) {
  req.flash = (type, message, extra = {}) => {
    req.session.flashes = req.session.flashes || [];
    req.session.flashes.push({ type, message, ...extra });
  };
  res.locals.flashes = (req.session && req.session.flashes) || [];
  if (req.session && req.session.flashes) delete req.session.flashes;
  next();
}

module.exports = { flash };
