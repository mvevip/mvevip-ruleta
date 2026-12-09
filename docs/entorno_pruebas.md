# Entorno de PRUEBAS (test)

Entorno paralelo y aislado de producción para validar cambios antes de desplegarlos. **No tiene dominio propio: se entra por la URL de CloudFront.**

| Elemento | Producción | Pruebas |
|---|---|---|
| URL | `https://autos.mvevip.com` | `https://d261d4hlf1b6pj.cloudfront.net` |
| Lambda | `MarketingVIP-Roulette-Api-prod` | `MarketingVIP-Roulette-Api-test` |
| Base de datos | `marketingvip_roulette` | `marketingvip_roulette_test` (usuario `ruleta_test`, solo esa base + lectura de `mve.mve_clientes`) |
| Bucket de frontends | `marketingvip-autos-frontend-021891594659-us-west-2` | `marketingvip-roulette-test-frontend-021891594659-us-west-2` |
| CloudFront | `E1ZMRVAW1NYIDC` | `E2TR3ZZIA7U057` |
| API Gateway | `s2pr0nlyce` | `lwvptk6zw2` |
| ZIP del API | `mvevip-recursos/marketingvip-roulette/api.zip` | `mvevip-recursos/marketingvip-roulette-test/api.zip` |
| Stack CloudFormation | (histórico, no se usa) | `MarketingVIP-Roulette-Test` (`deploy/aws-infrastructure-test.yaml`) |
| Rol de GitHub | `GitHubActions-MarketingVIP-Deploy` (entorno `production`) | `mvevip-ruleta-github-deploy-test` (entorno `test`) |
| Workflow | `deploy-prod.yml` (solo `main`) | `deploy-test.yml` (cualquier rama) |

## Flujo de trabajo
1. Se desarrolla en una rama y se prueba en local.
2. El responsable dice **"despliega en pruebas"** → se publica esa rama en el entorno de pruebas (por el workflow `deploy-test.yml` o con AWS CLI replicándolo) y se entrega la URL.
3. El responsable valida en pruebas. Las migraciones SQL de pruebas las ejecuta él en `marketingvip_roulette_test`.
4. Cuando todo está bien: PR a `main` (exactamente lo probado) y el responsable dice **"despliega en producción"** (backup previo, migraciones en la BD de producción ejecutadas por él, igual que siempre).
- Siempre se pregunta y el responsable confirma antes de cada despliegue. Producción solo se toca con la orden explícita "despliega en producción".

## Reglas del entorno de pruebas
- La franja naranja **ENTORNO DE PRUEBAS** aparece arriba en las tres apps (se compila con `VITE_ENV_LABEL`; producción no la lleva).
- Leads **anonimizados** (`Lead Prueba N`, `leadN@prueba.invalid`); `push_subscriptions`, `email_log`, `qr_scans`, `kiosk_sessions` y `spin_queue` van vacías.
- Brevo está habilitado (usa la Lambda real `mvevip-brevo`): probar SOLO con correos personales o de la empresa, nunca con correos de clientes.
- La consulta al CRM (`mve.mve_clientes`) es de solo lectura y real.
- Claves propias de pruebas: `KIOSK_KEY*` y VAPID distintos de producción (se leen en la consola de AWS, Lambda `MarketingVIP-Roulette-Api-test` → Configuración → Variables de entorno). `ADMIN_PIN` es el mismo que producción (el PIN desaparece en la Fase 1 del Admin nuevo).
- Reiniciar la base de pruebas: volver a ejecutar `deploy/test-env/01_copia_base_test.sql` (borra y recrea todo en `marketingvip_roulette_test`; no toca producción).
- La configuración del Lambda de pruebas se gestiona por AWS CLI/consola; **no hacer `update-stack`** sin revisar sus variables (reescribiría las de la plantilla).
- Las claves (`DB_PASSWORD`, `KIOSK_KEY*`, `VAPID_*`) viven solo en el Lambda de pruebas; no se guardan en el repositorio.
