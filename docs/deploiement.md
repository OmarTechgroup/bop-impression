# Mise en production sur le VPS

Procédure testée pour **Ubuntu 24.04 LTS** (2 vCPU, 2 Go de RAM minimum). Durée : environ 1 heure.
Remplacer `gestion.exemple.sn` par le domaine réel et `bop` par le nom d'utilisateur système choisi.

## 1. Préparer le serveur

```bash
sudo apt update && sudo apt upgrade -y
sudo adduser --disabled-password --gecos "" bop
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable

# Node.js 22 LTS
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs nginx mysql-server certbot python3-certbot-nginx
sudo npm install -g pm2

# Fuseau horaire (Dakar = UTC+0) : les dates sont stockées en UTC
sudo timedatectl set-timezone Africa/Dakar
```

## 2. Base de données MySQL 8

```bash
sudo mysql_secure_installation
sudo mysql
```

```sql
CREATE DATABASE adapub_gestion CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'adapub'@'localhost' IDENTIFIED BY 'MOT_DE_PASSE_FORT';
GRANT ALL PRIVILEGES ON adapub_gestion.* TO 'adapub'@'localhost';
FLUSH PRIVILEGES;
```

## 3. Installer l'application

```bash
sudo mkdir -p /srv/bop-gestion /srv/backups/bop-gestion && sudo chown -R bop:bop /srv/bop-gestion /srv/backups
sudo -iu bop
cd /srv/bop-gestion
git clone <URL_DU_DEPOT> .            # ou copie du dossier par scp/rsync
npm ci --omit=dev                     # dépendances de production
npm install --no-save @tailwindcss/cli tailwindcss && npm run build   # CSS minifié
cp .env.example .env && chmod 600 .env
```

Renseigner `.env` :

| Variable | Valeur en production |
| --- | --- |
| `NODE_ENV` | `production` |
| `APP_URL` | `https://gestion.exemple.sn` (obligatoire en https) |
| `TRUST_PROXY` | `1` (derrière Nginx) |
| `SESSION_SECRET` | 48 octets aléatoires : `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `DB_*` | identifiants créés à l'étape 2 |
| `ADMIN_EMAIL`, `ADMIN_NAME` | premier compte administrateur |
| `STORAGE_DIR` | laisser vide (`/srv/bop-gestion/storage`) |
| `FIREBASE_*` | voir l'étape 7 (facultatif) |

L'application **refuse de démarrer** en production si `SESSION_SECRET` (32 caractères minimum), `DB_PASSWORD` ou un `APP_URL` en https manquent.

```bash
npx sequelize-cli db:migrate --env production
npx sequelize-cli db:seed:all --env production    # affiche UNE FOIS le mot de passe provisoire de l'admin
```

> `sequelize-cli` est une dépendance de développement : si `npm ci --omit=dev` a été utilisé, lancer `npm install --no-save sequelize-cli` avant ces deux commandes.

## 4. Démarrer avec PM2

```bash
pm2 start ecosystem.config.js --env production
pm2 save
pm2 startup systemd -u bop --hp /home/bop     # puis exécuter la commande affichée avec sudo
pm2 install pm2-logrotate
curl -s http://127.0.0.1:3000/health          # {"status":"ok","db":"up",...}
```

## 5. Nginx et HTTPS

```bash
sudo cp /srv/bop-gestion/deploy/nginx.conf /etc/nginx/sites-available/bop-gestion
sudo sed -i 's/gestion.exemple.sn/VOTRE_DOMAINE/g' /etc/nginx/sites-available/bop-gestion
sudo ln -s /etc/nginx/sites-available/bop-gestion /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
# Premier certificat : commenter le bloc « listen 443 » le temps de lancer certbot, ou utiliser :
sudo certbot --nginx -d VOTRE_DOMAINE --redirect -m contact@VOTRE_DOMAINE --agree-tos
sudo nginx -t && sudo systemctl reload nginx
```

Le renouvellement du certificat est automatique (`systemctl list-timers | grep certbot`).

## 6. Sauvegardes

```bash
# ~/.my.cnf de l'utilisateur bop (chmod 600)
[mysqldump]
user=adapub
password=MOT_DE_PASSE_FORT

chmod +x /srv/bop-gestion/deploy/backup.sh
crontab -e     # ajouter :
30 2 * * * /srv/bop-gestion/deploy/backup.sh >> /srv/bop-gestion/logs/backup.log 2>&1
```

**Restauration :**

```bash
pm2 stop bop-gestion
gunzip -c /srv/backups/bop-gestion/db_AAAA-MM-JJ_HHMM.sql.gz | mysql adapub_gestion
tar -xzf /srv/backups/bop-gestion/storage_AAAA-MM-JJ_HHMM.tar.gz -C /srv/bop-gestion
pm2 start bop-gestion
```

Copier régulièrement les sauvegardes **hors du VPS** (rclone, voir la fin de `deploy/backup.sh`).

## 7. Notifications push (Firebase, facultatif)

1. Créer un projet sur https://console.firebase.google.com, ajouter une application **Web**.
2. *Paramètres du projet → Général* : copier `apiKey`, `messagingSenderId`, `appId`, `projectId` dans `FIREBASE_WEB_API_KEY`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_APP_ID`, `FIREBASE_PROJECT_ID`.
3. *Cloud Messaging → Certificats Web push* : générer une paire de clés, copier la clé publique dans `FIREBASE_VAPID_KEY`.
4. *Comptes de service* : générer une clé privée (JSON) ; copier `client_email` dans `FIREBASE_CLIENT_EMAIL` et `private_key` dans `FIREBASE_PRIVATE_KEY` (sur une ligne, avec les `\n`).
5. `pm2 reload bop-gestion`. Chaque utilisateur active les notifications depuis **Notifications → Activer**.

Sans ces variables, les notifications restent visibles dans l'application (cloche).

## 8. Mettre à jour l'application

```bash
cd /srv/bop-gestion
./deploy/backup.sh
git pull
npm ci --omit=dev && npm install --no-save @tailwindcss/cli tailwindcss sequelize-cli && npm run build
npx sequelize-cli db:migrate --env production
npx sequelize-cli db:seed:all --env production     # données de référence ajoutées (idempotent)
pm2 reload bop-gestion                             # sans coupure (mode cluster)
```

## 9. Surveillance

- `pm2 status`, `pm2 logs bop-gestion --lines 100` ; journaux JSON (pino).
- `GET /health` : `200` si la base répond, `503` sinon. À brancher sur un service de surveillance gratuit (UptimeRobot, Better Stack) toutes les 5 minutes.
- Journal des opérations sensibles : **Administration → Journal**.
