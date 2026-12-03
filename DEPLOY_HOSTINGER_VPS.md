# Guía de Despliegue en Producción — OpenLMS en Hostinger KVM VPS (Ubuntu 24.04)

Esta guía despliega **OpenLMS** como aplicación web progresiva (**PWA instalable HTTPS**) servida por **Nginx** contra **Supabase Cloud** (sin necesidad de abrir puertos de desarrollo ni ejecutar `vite preview`).

---

## 1. Conexión SSH y Preparación del Servidor (Ubuntu 24.04)

Conéctate por SSH a tu VPS desde tu terminal local:

```bash
ssh root@TU_IP_DEL_VPS
```

Actualiza paquetes e instala utilidades base (`git`, `curl`, `rsync`, `nginx`, `certbot`):

```bash
apt update && apt upgrade -y
apt install -y git curl rsync nginx certbot python3-certbot-nginx ufw
```

Instala **Node.js 20 LTS** (desde NodeSource):

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt install -y nodejs
node -v && npm -v
```

---

## 2. Firewall UFW (Puertos mínimos necesarios)

```bash
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable
ufw status
```

---

## 3. Apuntar el Dominio DNS al VPS

En el panel DNS de Hostinger (o tu registrador), crea los siguientes registros apuntando a la IP pública de tu VPS:

| Tipo | Nombre | Destino | TTL |
| :--- | :--- | :--- | :--- |
| `A` | `@` | `TU_IP_DEL_VPS` | `300` |
| `A` | `www` | `TU_IP_DEL_VPS` | `300` |

Verifica propagación antes de emitir SSL:

```bash
dig +short tudominio.com
```

---

## 4. Clonar OpenLMS y Configurar `.env` de Producción

```bash
mkdir -p /opt/openlms
git clone https://github.com/TU_USUARIO/TU_REPO.git /opt/openlms
cd /opt/openlms
cp .env.production.example .env
nano .env
```

Completa únicamente las variables de producción:

```env
VITE_SUPABASE_URL=https://fwcusczcthoyhvdhaypu.supabase.co
VITE_SUPABASE_ANON_KEY=tu_clave_publica_supabase
VITE_API_BASE_URL=
```

> **Importante:** Al dejar `VITE_API_BASE_URL=` vacío en producción, el frontend se comunica directamente con Supabase Cloud con **0 llamadas a `localhost:8080`**.

---

## 5. Configurar Nginx y Primer Despliegue

Copia la plantilla de Nginx y reemplaza `tudominio.com` por tu dominio real:

```bash
cp /opt/openlms/deploy/nginx-openlms.conf /etc/nginx/sites-available/openlms
sed -i 's/tudominio.com/TU_DOMINIO_REAL.com/g' /etc/nginx/sites-available/openlms
ln -sf /etc/nginx/sites-available/openlms /etc/nginx/sites-enabled/openlms
rm -f /etc/nginx/sites-enabled/default
```

Ejecuta el script de despliegue automatizado:

```bash
chmod +x /opt/openlms/deploy/deploy-vps.sh
/opt/openlms/deploy/deploy-vps.sh
```

---

## 6. Certificado HTTPS Gratuito (Let's Encrypt / Certbot)

Requisito obligatorio para **OAuth 2.0** y para que la **PWA sea instalable**:

```bash
certbot --nginx -d TU_DOMINIO_REAL.com -d www.TU_DOMINIO_REAL.com --redirect
```

Verifica renovación automática:

```bash
certbot renew --dry-run
```

---

## 7. Configuración Obligatoria en Supabase y Proveedores OAuth

### Supabase Dashboard → Authentication → URL Configuration
- **Site URL:** `https://TU_DOMINIO_REAL.com`
- **Redirect URLs:** agrega:
  - `https://TU_DOMINIO_REAL.com/**`
  - `https://www.TU_DOMINIO_REAL.com/**`

### Google Cloud Console (OAuth 2.0) / Microsoft Entra ID
- Verifica que el callback de Supabase (`https://<tu-proyecto>.supabase.co/auth/v1/callback`) esté registrado en **Authorized redirect URIs**.
- En **Authorized JavaScript origins** agrega `https://TU_DOMINIO_REAL.com`.

### Base de datos (SQL Editor de Supabase)
Asegúrate de haber ejecutado en orden:
1. `supabase_admin_panel.sql`
2. `supabase_admin_moderation.sql`

---

## 8. Actualizaciones Futuras con Un Solo Comando

Cada vez que subas cambios a GitHub (`git push origin main`), entra al VPS y ejecuta:

```bash
/opt/openlms/deploy/deploy-vps.sh
```

Esto ejecuta `git pull`, `npm ci`, `npm run build`, sincroniza `/var/www/openlms/dist` y recarga Nginx sin caída del servicio.

---

## 9. Opcional: Activar el Backend Java 21 en el mismo VPS

Solo si deseas ejecutar también el servicio opcional de `backend/`:

```bash
apt install -y openjdk-21-jdk maven
cd /opt/openlms/backend && mvn clean package -DskipTests
cp /opt/openlms/deploy/openlms-backend.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now openlms-backend
```

Luego descomenta los bloques `location /api/`, `/subir-archivo` y `/descargar-archivo` en `/etc/nginx/sites-available/openlms`, configura `VITE_API_BASE_URL=/api/v1` en `/opt/openlms/.env` y vuelve a correr `/opt/openlms/deploy/deploy-vps.sh`.
