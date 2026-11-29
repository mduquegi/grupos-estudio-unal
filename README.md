# Grupos de Estudio UNAL

Aplicación web para que estudiantes de la Universidad Nacional de Colombia **creen y encuentren grupos de estudio por materia**: buscas tu materia, ves cuántos cupos quedan, dónde y cuándo se reúnen, y te unes con un clic.

Proyecto final de *Tendencias en Administración de Sistemas Informáticos*, línea temática **A. Arquitectura de Microservicios y Contenedores**.

---

## Funcionalidades

- Registro e inicio de sesión **solo con correo `@unal.edu.co`**.
- Buscador de grupos por materia, modalidad (presencial o virtual) y día.
- Detalle del grupo con lugar o enlace, cupos e integrantes.
- Crear un grupo: el creador queda inscrito automáticamente.
- Unirse y salirse de un grupo, con control de cupo.
- Cancelar un grupo (solo quien lo creó).
- "Mis grupos": los que creé y a los que me uní.

## Arquitectura

```
                 Navegador
                     │  http://localhost:8080
                     ▼
        ┌──────────────────────────┐
        │  frontend (Nginx)        │  sirve HTML/CSS/JS
        │  proxy inverso           │  y reparte /api
        └─────┬──────────────┬─────┘
 /api/usuarios│              │/api/grupos
              ▼              ▼
     ┌──────────────┐  ┌──────────────┐
     │ ms-usuarios  │  │  ms-grupos   │   Node.js + Express
     │ registro,    │  │ grupos,      │   (comparten JWT_SECRET,
     │ login, JWT   │  │ cupos        │    no se llaman entre sí)
     └──────┬───────┘  └──────┬───────┘
            ▼                 ▼
     ┌─────────────────────────────────┐
     │  db (PostgreSQL 16)             │
     │  esquema usuarios | esquema grupos
     └─────────────────────────────────┘
```

| Contenedor | Tecnología | Puerto publicado | Responsabilidad |
|---|---|---|---|
| `frontend` | Nginx (alpine) | **8080** | Interfaz y puerta de entrada única |
| `ms-usuarios` | Node.js 24 + Express 5 | ninguno (interno 3001) | Registro, inicio de sesión, emisión de JWT |
| `ms-grupos` | Node.js 24 + Express 5 | ninguno (interno 3002) | Grupos, inscripciones y reglas de cupo |
| `db` | PostgreSQL 16 | 5433 (solo desarrollo) | Persistencia, un esquema por microservicio |

Solo Nginx es accesible desde afuera. Los microservicios y la base de datos se comunican dentro de la red interna de Docker Compose, encontrándose por el nombre del servicio (`db`, `ms-usuarios`, `ms-grupos`).

## Requisitos

- [Docker Desktop](https://www.docker.com/products/docker-desktop) (incluye Docker Compose), abierto y con *Engine running*.
- Git.
- Node.js **no** es necesario para ejecutar: cada microservicio instala sus dependencias dentro de su contenedor.

## Cómo ejecutarlo

**1. Clonar el repositorio**

```bash
git clone https://github.com/mduquegi/grupos-estudio-unal.git
cd grupos-estudio-unal
```

**2. Crear el archivo `.env`** a partir del ejemplo y poner un secreto propio:

```bash
cp .env.example .env
```

```
JWT_SECRET=una-frase-larga-y-secreta
```

**3. Levantar los 4 contenedores**

```bash
docker compose up -d --build
```

**4. Abrir** http://localhost:8080 y crear una cuenta con un correo `@unal.edu.co`.

### Comandos útiles

| Acción | Comando |
|---|---|
| Ver el estado de los contenedores | `docker compose ps` |
| Ver los registros en vivo | `docker compose logs -f` |
| Registros de un solo servicio | `docker compose logs ms-grupos` |
| Apagar (conserva los datos) | `docker compose down` |
| Reconstruir tras cambiar código | `docker compose up -d --build` |
| **Borrar la base de datos** y empezar de cero | `docker compose down -v` |

> `down -v` elimina el volumen con todos los usuarios y grupos. Úsalo solo si cambias `db/init.sql`.

## Pruebas

Con los contenedores corriendo, en una terminal bash (Git Bash o similar):

```bash
bash pruebas/pruebas-api.sh
```

El script ejecuta **47 pruebas** a través de Nginx: infraestructura, usuarios, grupos, seguridad (inyección SQL, tokens alterados) y una prueba de **concurrencia** en la que 10 estudiantes piden los 2 últimos cupos a la vez. Crea usuarios nuevos en cada ejecución, así que se puede repetir sin reiniciar la base de datos. Termina con código 0 solo si todas pasan.

Salida esperada:

```
Resultado: 47 pasaron, 0 fallaron, 47 en total
```

## API

Todas las rutas se consumen en `http://localhost:8080`. Las rutas marcadas con 🔒 requieren el encabezado `Authorization: Bearer <token>`.

**ms-usuarios**

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/usuarios/salud` | Estado del servicio |
| POST | `/api/usuarios/registro` | Crear cuenta (`nombre`, `correo`, `password`, `carrera`) |
| POST | `/api/usuarios/login` | Iniciar sesión; devuelve `token` y `usuario` |
| GET | `/api/usuarios/perfil` 🔒 | Datos del usuario actual |

**ms-grupos**

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/grupos/salud` | Estado del servicio |
| GET | `/api/grupos/materias` 🔒 | Lista de materias |
| GET | `/api/grupos?materia=&modalidad=&fecha=` 🔒 | Buscar grupos próximos (filtros opcionales; `fecha` en `AAAA-MM-DD`) |
| GET | `/api/grupos/mios` 🔒 | Grupos creados y grupos a los que me uní |
| GET | `/api/grupos/:id` 🔒 | Detalle con integrantes |
| POST | `/api/grupos` 🔒 | Crear grupo |
| POST | `/api/grupos/:id/unirse` 🔒 | Unirse |
| DELETE | `/api/grupos/:id/salir` 🔒 | Salirse |
| DELETE | `/api/grupos/:id` 🔒 | Cancelar (solo el creador) |

Los errores responden `{"error": "mensaje"}` con el código HTTP correspondiente (400, 401, 403, 404 o 409).

## Estructura del proyecto

```
grupos-estudio-unal/
├── docker-compose.yml      # orquestación de los 4 servicios
├── .env.example            # variables necesarias (copiar a .env)
├── db/
│   └── init.sql            # esquemas, tablas y materias iniciales
├── ms-usuarios/
│   ├── Dockerfile
│   └── src/
│       ├── index.js        # rutas: registro, login, perfil
│       └── db.js           # conexión a PostgreSQL
├── ms-grupos/
│   ├── Dockerfile
│   └── src/
│       ├── index.js        # rutas y reglas de negocio de grupos
│       ├── auth.js         # verificación del token JWT
│       └── db.js
├── frontend/
│   ├── Dockerfile
│   ├── nginx.conf          # servidor web + proxy inverso
│   └── public/             # HTML, CSS y JavaScript de las pantallas
└── pruebas/
    └── pruebas-api.sh      # pruebas automatizadas de la API
```

## Decisiones técnicas destacadas

- **Un esquema por microservicio.** Ningún servicio toca las tablas del otro. Por eso ms-grupos guarda una copia del nombre del usuario (tomada del token) en lugar de consultar a ms-usuarios.
- **JWT con secreto compartido.** ms-grupos verifica el token por su cuenta, sin llamar a ms-usuarios en cada petición.
- **Cupos sin carreras.** Unirse ocurre en una transacción con `SELECT … FOR UPDATE`: dos personas nunca pueden tomar el mismo último cupo.
- **Seguridad.** Contraseñas con bcrypt, consultas parametrizadas contra inyección SQL, escape de texto en el frontend contra XSS y secretos fuera del repositorio (`.env`).
- **Healthcheck.** Los microservicios esperan a que PostgreSQL esté listo antes de arrancar.

## Equipo

| Integrante | Responsabilidad |
|---|---|
| _Integrante 1_ | Frontend y Nginx |
| _Integrante 2_ | ms-usuarios y autenticación |
| _Integrante 3_ | ms-grupos y base de datos |

Universidad Nacional de Colombia · 2026
