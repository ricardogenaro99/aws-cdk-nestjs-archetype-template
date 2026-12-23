# AWS CDK + NestJS Archetype Template

Arquetipo para construir microservicios **serverless en AWS** con **NestJS 11**, **TypeScript**, **AWS CDK v2** y **pnpm workspaces**, organizado por capas (Dominio → Aplicación → Infraestructura).

Incluye un dominio de ejemplo completo (`task-manager`: CRUD de tareas sobre DynamoDB expuesto por API Gateway REST) y una biblioteca de constructores CDK (`Template*`) que aplican naming, cifrado y políticas de retención por ambiente.

> [!NOTE]
> Este repositorio es una **plantilla** (topic `scaffold-template`). Contiene un [`template.config.json`](template.config.json) consumido por el Scaffolder CLI de [@ricardogenaro99](https://github.com/ricardogenaro99). Ver [Uso como plantilla](#-uso-como-plantilla-scaffolder-cli).

---

## 📑 Contenido

- [Stack](#-stack)
- [Requisitos](#-requisitos)
- [Inicio rápido](#-inicio-rápido)
- [Estructura del repositorio](#-estructura-del-repositorio)
- [Scripts disponibles](#-scripts-disponibles)
- [Variables de entorno](#-variables-de-entorno)
- [API del dominio de ejemplo](#-api-del-dominio-de-ejemplo)
- [Desarrollo local](#-desarrollo-local)
- [Build y despliegue](#-build-y-despliegue)
- [Calidad de código](#-calidad-de-código)
- [Uso como plantilla (Scaffolder CLI)](#-uso-como-plantilla-scaffolder-cli)
- [Limitaciones conocidas](#-limitaciones-conocidas)
- [Documentación relacionada](#-documentación-relacionada)

---

### 🧰 Topología Zero-Cost Serverless & Stack

El arquetipo implementa la arquitectura **Zero-Cost Serverless Direct Connect** probada en producción en el ecosistema Genaryth: cómputo AWS Lambda Core sin VPC (acceso a internet directo a costo $0.00), base de datos PostgreSQL Serverless externa (Neon / Supabase con pooling nativo PgBouncer) y persistencia NoSQL / Object Storage con DynamoDB y Amazon S3.

| Capa               | Tecnología                                | Versión / Característica                                    |
| ------------------ | ----------------------------------------- | ----------------------------------------------------------- |
| Runtime            | Node.js                                   | `>=22` (`.nvmrc` = `22`), Lambda `nodejs22.x`               |
| Lenguaje           | TypeScript                                | `^5.5.2` (Strict Typecheck dual monorepo)                   |
| Framework          | NestJS (`@nestjs/common`, `@nestjs/core`) | `11.1.21` (solo `ApplicationContext`, sin HTTP server)      |
| ORM & Datos        | Prisma ORM (`@prisma/client`) & DynamoDB  | PostgreSQL Serverless (Neon/Supabase) + DynamoDB            |
| Connection Pool    | PgBouncer nativo                          | `DATABASE_URL` (Pooler :6543) vs `DIRECT_URL` (DDL :5432)   |
| Secretos & FinOps  | AWS SSM Parameter Store Standard          | Parámetros string a costo $0.00 (sin Secrets Manager $0.40) |
| Middlewares Lambda | `@middy/core`                             | `4.5.5`                                                     |
| IaC                | `aws-cdk-lib` / `aws-cdk` (CLI)           | `^2.182.0` (Stack CDK v2 modular)                           |
| SDK AWS            | `@aws-sdk/*` v3 (DynamoDB, S3, SSM, SFN)  | `^3.609` (excluido del bundle Lambda `/app`)                |
| Servidor local     | Express + Swagger                         | `^5.2` en puerto `3001` (ADR-013)                           |
| Gestor de paquetes | pnpm (workspaces)                         | `packageManager: pnpm@11.14.0`                              |

---

## 📋 Requisitos

- **Node.js 22+** (`nvm use` toma la versión de [`.nvmrc`](.nvmrc)).
- **pnpm 9+** (se fuerza con `preinstall: npx only-allow pnpm`; `npm`/`yarn` fallan a propósito).
- **Credenciales AWS** (vía `.env`, `AWS_PROFILE` o `~/.aws/credentials`) para desplegar **y también para el servidor local**, que lee/escribe en DynamoDB real.
- Cuenta/región con **`cdk bootstrap`** ejecutado (una vez).

---

## 🚀 Inicio rápido

```bash
# 1. Instalar (dispara postinstall → build completo en /app)
pnpm install

# 2. Configurar entorno local
cp .env.example .env   # completar credenciales y STAGE

# 3. Primer despliegue (crea tabla DynamoDB, Lambda y API Gateway)
pnpm run infra:bootstrap   # solo la primera vez por cuenta/región
pnpm run build             # asegura que /app tenga el último código
pnpm run infra:deploy

# 4. Copiar el nombre de la tabla creada a TASKS_TABLE_NAME en .env y levantar local
pnpm run dev
```

---

## 🗂️ Estructura del repositorio

```text
.
├── .husky/                         # Hooks git: pre-commit (tsc) y commit-msg (commitlint)
├── .vscode/                        # Settings y extensiones recomendadas (versionado)
├── infrastructure/                 # Workspace pnpm "@genaryth/archetype-infra" (app + biblioteca CDK)
│   ├── bin/infrastructure.ts       # Entrypoint CDK: carga ../../.env e instancia el stack
│   ├── lib/
│   │   ├── common/                 # config.ts (config por STAGE) y enum.ts
│   │   ├── construct/              # Constructores Template* (api, database, lambda, orchestration, sm, ssm, storage)
│   │   ├── interface/              # ConfigByStage
│   │   ├── module/task-manager/    # Infra del dominio: tabla + lambda + rutas /tasks
│   │   ├── util/                   # ConfigUtil (stage, tags) y Util (ids con hash)
│   │   ├── infrastructure.stack.ts # Orquestador: API compartida + módulos
│   │   └── index.ts                # Barrel de la biblioteca
│   └── cdk.json
├── server-local/                   # Servidor Express de desarrollo con carga dinámica de módulos
│   ├── server.local.ts
│   ├── local-bootstrap.helper.ts   # Contexto NestJS singleton para local
│   └── modules/task-manager.local.ts
├── src/
│   ├── common/
│   │   ├── application/            # RequestDto, excepciones (AppException, CustomException), logger + AsyncLocalStorage
│   │   ├── core/                   # Middlewares middy, catálogo ECORE-*, wrapper instrumentado, excepciones base
│   │   ├── infrastructure/         # Helpers reutilizables: DynamoDbHelper, S3Helper, HttpHelper (aún sin uso en el ejemplo)
│   │   ├── supports/LogContext.ts
│   │   ├── Injectable.ts           # Re-export de @nestjs/common Injectable
│   │   └── Logger.ts               # Re-export de CustomLoggerSupport
│   └── task-manager/               # Dominio de ejemplo
│       ├── domain/                 # model/Task.ts, repository/TaskRepository.ts (puerto), service/TaskDomainService.ts
│       ├── application/            # TaskService, dto/request (Create/Update), validation/TaskValidation
│       └── infrastructure/
│           ├── bootstrap/          # App.ts (handler API), Step.ts (handler Step Functions), HandlerCore, AppModule, AppContextHelper
│           ├── controller/         # TaskController (acciones) y TaskModule (DI)
│           └── repository/         # TaskAwsRepository (DynamoDB)
├── app/                            # ⚙️ Generado por el build (gitignored). Es el asset que se sube a Lambda
├── prepareBuild.ts                 # Genera app/package.json solo con deps de runtime
├── run-cdk.ts                      # Lanzador de CDK que inyecta .env
├── template.config.json            # Metadatos para el Scaffolder CLI
├── ARCHITECTURE.md
└── package.json
```

---

## 📜 Scripts disponibles

| Script                             | Qué hace realmente                                                                                                |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `pnpm install`                     | Instala workspaces y dependencias (`pnpm`).                                                                       |
| `pnpm run build`                   | Compila `src/` (`tsc`) y genera empaquetado optimizado en `/app` (`prepareBuild.ts` + `package:install`).         |
| `pnpm run dev`                     | Servidor Express con `node --watch` (recarga automática) en `PORT` o `3001` (ADR-013).                            |
| `pnpm run typecheck`               | Verificación de tipos TypeScript (`tsc --noEmit`) en raíz y workspace `infrastructure`.                           |
| `pnpm run infra:bootstrap`         | `cdk bootstrap` vía `run-cdk.ts`.                                                                                 |
| `pnpm run infra:synth`             | `pnpm run build` y genera `cdk.out/` (`cdk synth`).                                                               |
| `pnpm run infra:diff`              | `pnpm run build` y compara cambios contra CloudFormation (`cdk diff`).                                            |
| `pnpm run infra:deploy`            | `pnpm run build` y despliega infraestructura y Lambdas en AWS (`cdk deploy`).                                     |
| `pnpm run infra:deploy:fast`       | `pnpm run build` y despliega con hotswap (`cdk deploy --hotswap`).                                                |
| `pnpm run infra:destroy`           | `cdk destroy`.                                                                                                    |
| `pnpm run db:generate`             | Genera el cliente tipado de Prisma ORM (`prisma generate`).                                                       |
| `pnpm run db:push`                 | Sincroniza el esquema Prisma con la base de datos sin generar migraciones (`prisma db push`).                     |
| `pnpm run db:migrate`              | Crea y aplica migraciones DDL con Prisma CLI (`prisma migrate dev`).                                              |
| `pnpm run db:deploy`               | Aplica migraciones pendientes en entornos de CI/CD (`prisma migrate deploy`).                                     |
| `pnpm run db:studio`               | Abre la consola interactiva Prisma Studio en el navegador.                                                        |
| `pnpm run cd:local`                | Titanium CD Runner: despliegue local automatizado con hotswap (~15s) y sincronización de DB opcional.             |
| `pnpm run cd:local:full`           | Titanium CD Runner: despliegue completo CloudFormation a AWS (`--full`).                                          |
| `pnpm test`                        | Pruebas con `node:test` (handler, errores, validación e infraestructura).                                         |
| `pnpm run lint` / `lint:fix`       | ESLint (flat config, `typescript-eslint` recommended + prettier).                                                 |
| `pnpm run format` / `format:check` | Prettier sobre `ts, js, json, md, yml, yaml`.                                                                     |
| `pnpm run ci:local`                | Titanium Local CI Runner: ejecuta secuencialmente Security Harness, Typecheck, Tests, CDK Synth, Linter y Format. |
| `pnpm run ci:local:fast`           | Modo rápido del Local CI Runner (omite pruebas y formato Prettier).                                               |
| `pnpm run harness:check`           | Enforcer local de seguridad, escaneo de secretos y límites arquitectónicos.                                       |

### 📦 Gestión con PNPM Workspaces (`pnpm --filter`)

El repositorio está estructurado como un monorepo administrado con **pnpm workspaces** (`pnpm-workspace.yaml`), separando el código fuente de aplicación (`@genaryth/archetype-api` en la raíz) de la infraestructura CDK (`@genaryth/archetype-infra` en `infrastructure/`).

Para interactuar de manera precisa con un paquete específico sin salir de la raíz del monorepo, usa la bandera `--filter`:

```bash
# Ejecutar comandos de infraestructura aislados
pnpm --filter @genaryth/archetype-infra run build
pnpm --filter @genaryth/archetype-infra run synth
pnpm --filter @genaryth/archetype-infra run diff
pnpm --filter @genaryth/archetype-infra run deploy

# Agregar o actualizar dependencias en un paquete específico
pnpm --filter @genaryth/archetype-infra add <dependencia>
pnpm --filter @genaryth/archetype-api add <dependencia>

# Ejecutar scripts en paralelo o recursivamente en todos los workspaces
pnpm -r run build
```

---

## 🔐 Variables de entorno

Se leen desde `.env` en la raíz (gitignored) por `run-cdk.ts`, `infrastructure/bin/infrastructure.ts` y `server-local`. Plantilla: [`.env.example`](.env.example).

| Variable                                                            | Usada por              | Descripción                                                                                                           |
| ------------------------------------------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` / `AWS_SESSION_TOKEN` | CDK, SDK local         | Credenciales. Alternativa: `AWS_PROFILE`.                                                                             |
| `AWS_REGION` / `AWS_DEFAULT_REGION`                                 | CDK, SDK local         | Región destino del despliegue y del SDK.                                                                              |
| `STAGE`                                                             | CDK                    | `DESA` (default) \| `TEST` \| `PROD`. Define naming, retención de logs y `RemovalPolicy`.                             |
| `TASKS_TABLE_NAME`                                                  | Lambda, servidor local | Tabla DynamoDB de tareas. En Lambda la inyecta CDK; en local debes copiarla del despliegue.                           |
| `DATABASE_URL`                                                      | Prisma, Lambda, Local  | Cadena de conexión con PgBouncer (`-pooler` en puerto 6543) para runtime serverless.                                  |
| `DIRECT_URL`                                                        | Prisma CLI, DDL        | Cadena de conexión directa (puerto 5432 sin pooler) para migraciones DDL y Prisma Studio.                             |
| `JWT_SECRET`                                                        | Auth, Lambda, SSM      | Secreto para firmar tokens JWT. Obligatorio en `TEST` y `PROD`: sin él, `synth`, `diff`, `deploy` y `destroy` fallan. |
| `PORT`                                                              | Servidor local         | Puerto del servidor Express (default `3001` según segregación ADR-013).                                               |

Variables inyectadas automáticamente a toda Lambda creada con `TemplateLambdaFunction`: `TZ=America/Lima`, `STAGE`, `NODE_ENV`, `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`.

> [!TIP]
> **FinOps Zero-Cost con SSM Parameter Store:**
> El arquetipo erradica el cobro mensual recurrente de AWS Secrets Manager ($0.40/mes por cada secreto) sustituyéndolo por parámetros `ssm.StringParameter` Standard (`$config.ssmRootPath/jwt-secret`) a **costo $0.00**. La Lambda Core recibe permisos `grantRead` automáticos.
>
> Cualquier variable de entorno de la Lambda cuyo valor empiece con `ssm:` (p. ej. `DB_URL=ssm:/ARCHETYPE/DESA/db-url`) se resuelve dinámicamente contra SSM Parameter Store en la primera invocación del contenedor (`ssmMiddleware`).

---

## 📡 API del dominio de ejemplo

Definida en [`task-manager.infra.ts`](infrastructure/lib/module/task-manager/task-manager.infra.ts). API Gateway usa integración **no-proxy** con plantilla VTL que envía a la Lambda un evento `{ action, body, pathParameters, queryStringParameters, headers }`.

| Método   | Ruta          | `action`     | Body                                                                                        | Respuesta OK |
| -------- | ------------- | ------------ | ------------------------------------------------------------------------------------------- | ------------ |
| `POST`   | `/tasks`      | `createTask` | `{ "title": string (obligatorio), "description": string }`                                  | `201`        |
| `GET`    | `/tasks`      | `getTasks`   | —                                                                                           | `200`        |
| `GET`    | `/tasks/{id}` | `getTask`    | —                                                                                           | `200`        |
| `PUT`    | `/tasks/{id}` | `updateTask` | `{ "title"?, "description"?, "status"?: PENDING \| IN_PROGRESS \| COMPLETED \| CANCELLED }` | `200`        |
| `DELETE` | `/tasks/{id}` | `deleteTask` | —                                                                                           | `200`        |

> [!IMPORTANT]
> **Autenticación en AWS:** `TemplateRestApi` configura por defecto `authorizationType: IAM` **y** `apiKeyRequired: true` en todos los métodos (CORS abierto a todos los orígenes). Para invocar la API desplegada necesitas firmar con **SigV4** y enviar el header **`x-api-key`** (la API Key y el Usage Plan se crean en el mismo stack; el valor se obtiene desde la consola o `aws apigateway get-api-key --include-value`).

---

## 💻 Desarrollo local

```bash
# Iniciar con recarga automática
pnpm run dev
```

- Levanta Express en `http://localhost:3001` y monta automáticamente cada archivo `server-local/modules/*.local.ts` que exporte `path`, `router`, `initialize`, `cleanup` y `printHelp`.
- Asigna un `requestId` por petición (header `x-request-id` o generado) usando `AsyncLocalStorage`, para que aparezca en los logs.
- Usa **DynamoDB real**: necesitas credenciales y `TASKS_TABLE_NAME` apuntando a una tabla desplegada.

> [!NOTE]
> **Convención de Puertos del Ecosistema Genaryth (ADR-013):**
> Para garantizar coexistencia armónica y evitar colisiones en entornos locales multi-servicio:
>
> - **Puerto `3000`:** Aplicaciones Web Frontend (Next.js / React)
> - **Puerto `3001`:** Microservicios Backend y APIs Serverless (este arquetipo)
> - **Puerto `3002`:** Hubs de Gestión, CMS y Paneles de Control (Studio Hub)

```bash
curl http://localhost:3001/tasks
curl http://localhost:3001/tasks/task-1
curl -X POST http://localhost:3001/tasks -H "Content-Type: application/json" \
  -d '{"title":"Mi tarea","description":"Detalle"}'
curl -X PUT http://localhost:3001/tasks/task-1 -H "Content-Type: application/json" \
  -d '{"status":"COMPLETED"}'
curl -X DELETE http://localhost:3001/tasks/task-1
```

> [!WARNING]
> El servidor local **invoca el controlador directamente** y no pasa por el handler Lambda (`App.handler`) ni por los middlewares middy. Los errores devuelven el mismo estado y cuerpo que en AWS, pero el mapeo de eventos de API Gateway no se prueba en local: lo cubre `pnpm test`. En éxito, la respuesta local va dentro de `{ payload }`; en AWS llega el resultado directo.

---

## 📦 Build y despliegue

1. **`tsc`** compila `src/**` a `app/src/**` (`rootDir: ./`, `outDir: app`).
2. **`prepareBuild.ts`** copia el `package.json` raíz a `app/package.json` quitando `devDependencies`, `@aws-sdk/*`, `aws-sdk`, `aws-lambda` y `express` (el SDK v3 ya viene en el runtime `nodejs22.x`).
3. **`postbuild`** instala solo dependencias de producción dentro de `app/`.
4. **CDK** empaqueta `app/` completo como código de **todas** las Lambdas creadas con `TemplateLambdaFunction` (`Code.fromAsset('app')`).

Los comandos `infra:*` pasan por [`run-cdk.ts`](run-cdk.ts), que carga `.env` (si existe) y ejecuta `npx cdk <comando>` dentro de `infrastructure/`. Sin `.env` se usan las credenciales globales.

> [!CAUTION]
> El stack **no fija `env` (account/region)**: se despliega en la cuenta de las credenciales activas, sin importar `config.account.id`. Verifica tu perfil antes de `infra:deploy` / `infra:destroy`.

---

## 🛡️ Calidad de código & Titanium Local CI Runner

- **Local CI Runner (`pnpm run ci:local`)**: Ejecuta localmente la batería integral de calidad previa a cualquier commit/push:
  1. `🔒 Security & Local Harness Check`: Escaneo de fuga de secretos y límites de cuota AWS.
  2. `📐 TypeScript Typecheck (Dual Monorepo)`: Chequeo estricto de tipos en raíz e `infrastructure/`.
  3. `🧪 Test Suite (node:test)`: Pruebas del handler, errores e infraestructura.
  4. `☁️ AWS CDK Infrastructure Synth Validation`: Síntesis limpia de CloudFormation (`cdk synth`).
  5. `🧹 Code Quality & ESLint Linter`: Verificación estática con ESLint 9 (Flat Config).
  6. `✨ Code Style Formatting Check`: Validación de estilo y consistencia con Prettier.
- **Pre-commit** ([`.husky/pre-commit`](.husky/pre-commit)): `npx tsc` (solo `src/`; la infraestructura no se compila aquí).
- **Commit-msg**: `commitlint` con `@commitlint/config-conventional` (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`…).
- **ESLint** flat config: `eslint` + `typescript-eslint` recommended + `eslint-config-prettier`; `no-explicit-any` en `warn`; `no-unused-vars` en `error` (ignora `_prefijo`).
- **Prettier**: comillas simples, `trailingComma: all`, `printWidth: 120`, `endOfLine: lf`.
- **TypeScript**: `src/` usa `strictNullChecks` (no `strict`; `noImplicitAny: false`). `infrastructure/` usa `strict: true` + `noUnusedLocals/Parameters`.
- **Tests** (`pnpm test`): `node:test` con `ts-node`, sin dependencias extra. Cubren el handler con eventos de API Gateway, los errores, la validación, el servidor local y la plantilla de CDK.

---

## 🧩 Uso como plantilla (Scaffolder CLI)

El CLI descubre repos con el topic `scaffold-template`, lee [`template.config.json`](template.config.json), clona sin historial, pregunta los valores (`prompts`), aplica `replacements`, crea `.env` desde `.env.example`, ejecuta los hooks y elimina los archivos de `cleanup` (incluido el propio `template.config.json`).

Los reemplazos se hacen sobre **literales reales del código** (p. ej. `aws-cdk-nestjs-archetype-template`, `ARCHETYPE`, `TemplateCdkBaseStack`), de modo que la plantilla sigue compilando y desplegándose tal cual sin pasar por el CLI.

> [!NOTE]
> Los IDs de cuenta AWS por ambiente están fijos en [`config.ts`](infrastructure/lib/common/config.ts). Tras instanciar, revísalos o parametrízalos.

---

## ⚠️ Limitaciones conocidas

Comportamiento actual verificado en el código:

| #   | Área            | Descripción                                                                                                                                                      |
| --- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Verificación    | Los errores `400` y `404` están comprobados en un despliegue real; el resto (`500`, timeouts), solo con la plantilla sintetizada.                                |
| 2   | Secretos        | `JWT_SECRET` y `DATABASE_URL` llegan a la Lambda en claro como variables de entorno. `ssmMiddleware` ya resuelve valores `ssm:<ruta>`, pero el stack no los usa. |
| 3   | Stage           | Un `STAGE` no reconocido (p. ej. `PRD`) se trata como `DESA`, incluida la comprobación de `JWT_SECRET`.                                                          |
| 4   | HTTP            | `http.helper.ts` propaga el estado del servicio externo, incluye su URL en el mensaje y registra el cuerpo del error.                                            |
| 5   | Validación      | `POST /tasks` solo valida `title`.                                                                                                                               |
| 6   | Payload         | Si el body trae una clave `payload`, el middleware usa solo su contenido.                                                                                        |
| 7   | Identificadores | `task-${Date.now()}` puede repetirse con peticiones simultáneas.                                                                                                 |
| 8   | Scaffolder      | `STACK_NAME` no tiene efecto: el nombre del stack sale de `config.service.name`.                                                                                 |
| 9   | Step Functions  | `Step.handler` es un ejemplo: el stack no crea ninguna State Machine que lo use.                                                                                 |

---

## 📚 Documentación relacionada

- [ARCHITECTURE.md](ARCHITECTURE.md): capas, flujo de una invocación, decisiones de diseño y cómo agregar un dominio.
- [infrastructure/README.md](infrastructure/README.md): biblioteca CDK, constructores, naming y configuración por ambiente.

---

## 👤 Autor

**Ricardo Genaro** · [@ricardogenaro99](https://github.com/ricardogenaro99)
