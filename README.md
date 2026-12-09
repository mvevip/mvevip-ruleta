# 🏎️ Marketing VIP - Ruleta de Feria, Kioscos y Campañas por Correo
> **Empresa:** Marketing VIP · *"Especialistas en sueños"* · Color corporativo `#9AC31C`  
> **Producción:** [https://autos.mvevip.com](https://autos.mvevip.com)

> **Estado vigente, decisiones, procedimientos de despliegue, backups y pendientes:** ver [MEMORIA.md](MEMORIA.md) (es la fuente de verdad). Este README resume la arquitectura y cómo trabajar con el proyecto.

Plataforma de captación de leads para stands de ferias y campañas: el visitante se registra en su celular, gira una ruleta (en pantalla gigante, en un kiosco o en su propio celular) y gana un premio con ticket de canje. Incluye un panel de administración PWA con notificaciones push.

---

## 🏗️ Arquitectura (AWS 100% serverless, un solo dominio)
```
 [ DNS: autos.mvevip.com ] → [ CloudFront ]
      ├── /*           → S3: app móvil de clientes (frontend-mobile)
      ├── /pantalla/*  → S3: pantallas de stand y kiosco (frontend-screen)
      ├── /admin/*     → S3: panel admin PWA (frontend-admin)
      └── /api/*       → API Gateway (HTTP API) → Lambda Node.js 20 (api) → RDS MySQL (us-west-2)
```
Región `us-west-2`. Local: Docker Compose (MySQL local `5501`, API `5500`, pantalla `5502`, móvil `5503`, admin `5504`).

## 🎯 Frentes y rutas (`https://autos.mvevip.com`)
| Frente | Ruta |
| :--- | :--- |
| Autos (stand 1) | `/` (celular) · `/pantalla` (pantalla de stand) |
| Ford Quito Motors (stand 2) | `/formulario2` · `/pantalla2` |
| Cartelería de stand | `/pantalla?view=qr` · `?view=slider` · `?view=combo` (igual en `/pantalla2`) |
| Correo: cuotas | `/?view=mail&ev=cuotas&correo=<correo>&c=campana_cuotas` |
| Correo: general | `/?view=mail&ev=general&correo=<correo>&c=campana_general` (hasta 31-dic-2026) |
| Kiosco histórico | `/pantalla/?screen=KIOSK_01` (arriba) · `/pantalla/?view=kiosk-button&screen=KIOSK_01&k=<clave>` (abajo) |
| Feria Riobamba / Ambato (cerradas el 15-nov-2026) | `/pantalla/?screen=RIO_STAND\|AMB_STAND` · kioscos `RIO_KIOSK\|AMB_KIOSK` · correo `ev=riobamba\|ambato` |
| QR dinámicos | `/api/q/<slug>` (redirección 302 configurable desde el Admin) |
| Admin | `/admin/` (panel con menú lateral, tema claro, PWA, notificaciones push) |
| API | `/api/*` (health real: `/health`) |

Detalle de cada frente, endpoints y decisiones: secciones 1 y 2 de [MEMORIA.md](MEMORIA.md).

## ✨ Funciones principales
- **Ruleta sincronizada:** pantalla gigante o kiosco + celular (polling ligero, funciona con Wi-Fi inestable; en producción no hay WebSockets).
- **Premios ponderados** con stock y límites diarios por día de Quito; catálogos por stand/ciudad/campaña, con íconos de viaje.
- **Kiosco de 2 pantallas** con impresión de boarding pass en térmica (ver `docs/kiosco_impresion_instalador.md`) y **tema claro/oscuro** por kiosco para uso al aire libre.
- **Campañas por correo (Brevo):** enlace personalizado con consulta de solo lectura al CRM; correo de bienvenida por plantilla de Brevo; cita del sábado (cuotas) o pase de feria.
- **Admin:** premios, leads (CSV), canje, métricas por evento y frente, pantallas, canales de acceso, datos y cierre de ferias, usuarios demo, **QR dinámicos** con conteo de escaneos y **notificaciones push VAPID** (`docs/notificaciones_push_vapid.md`; guía de diseño `docs/admin_design_system.md`).
- **Validaciones Ecuador:** celular de 10 dígitos que inicia con `09`, correo RFC, una participación por stand/ciudad/canal.
- **Seguridad aplicada:** CORS restringido a `autos.mvevip.com`, rate limits, hora de Quito en todo lo mostrado. Pendientes de seguridad (PIN, Turnstile, WAF, RDS): ver sección 5 y 6 de MEMORIA.md.

## 🗂️ Estructura del repositorio
`api/` (Express + Lambda) · `frontend-mobile/` · `frontend-screen/` · `frontend-admin/` · `deploy/` (`init_db.sql`, `migrations/002..015`, scripts de despliegue/rollback, `tools/` con pruebas e2e y simuladores) · `docs/` · `.github/workflows/` (despliegue manual).

## 🐳 Ejecución local
```bash
docker compose up -d --build
```
API `http://localhost:5500` · MySQL `5501` · Pantalla `5502` · Móvil `5503` · Admin `5504`. El Admin entra con correo + clave + verificación en dos pasos (Google/Microsoft Authenticator). El primer superadmin se crea desde el login con la clave de arranque (`ADMIN_PIN` de tu `.env` local; no se documenta aquí) y exige `ADMIN_SESSION_SECRET` y `MFA_ENC_KEY` (ver `.env.example`). Detalle en `MEMORIA.md` (A18). Las pruebas e2e están en `deploy/tools/` (requieren MariaDB local con `deploy/init_db.sql` y `deploy/tools/local_mve_schema.sql`).

## ☁️ Despliegue
Solo con orden explícita del responsable y **nunca** con `deploy_aws.sh`/`deploy_aws.ps1` (desactualizados y reescribirían la configuración del Lambda). Procedimiento vigente:
1. El responsable ejecuta en RDS las migraciones SQL nuevas (`deploy/migrations/`). La IA nunca toca la BD.
2. GitHub Actions → *Deploy producción* (`workflow_dispatch`, solo desde `main`, pide nombre de backup y confirmar migraciones), o publicación directa con AWS CLI siguiendo "Procedimiento de despliegue estándar" de MEMORIA.md.
3. Rollback: `deploy/rollback_pre_mail.sh <backup>` (no revierte BD ni variables del Lambda).

## 🔒 Seguridad
Credenciales y `.env` están en `.gitignore`; `.env.example` es la plantilla. No guardar secretos en el repositorio ni en este README.
