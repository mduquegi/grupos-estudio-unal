-- Un esquema por microservicio: cada servicio es "dueño" de sus tablas
CREATE SCHEMA usuarios;
CREATE SCHEMA grupos;

-- ===== Datos del microservicio de USUARIOS =====
CREATE TABLE usuarios.usuarios (
    id            SERIAL PRIMARY KEY,
    nombre        VARCHAR(100) NOT NULL,
    correo        VARCHAR(150) NOT NULL UNIQUE
                  CHECK (correo LIKE '%@unal.edu.co'),
    password_hash TEXT NOT NULL,
    carrera       VARCHAR(100),
    creado_en     TIMESTAMPTZ DEFAULT NOW()
);

-- ===== Datos del microservicio de GRUPOS =====
CREATE TABLE grupos.materias (
    id     SERIAL PRIMARY KEY,
    codigo VARCHAR(20)  NOT NULL UNIQUE,
    nombre VARCHAR(150) NOT NULL
);

CREATE TABLE grupos.grupos (
    id             SERIAL PRIMARY KEY,
    materia_id     INT NOT NULL REFERENCES grupos.materias(id),
    creador_id     INT NOT NULL,   -- id del usuario (vive en el otro servicio)
    creador_nombre VARCHAR(100) NOT NULL,
    tema           VARCHAR(150) NOT NULL,
    descripcion    TEXT,
    fecha_hora     TIMESTAMPTZ NOT NULL,
    modalidad      VARCHAR(20) NOT NULL
                   CHECK (modalidad IN ('presencial', 'virtual')),
    lugar_o_enlace VARCHAR(255) NOT NULL,
    cupo_maximo    INT NOT NULL CHECK (cupo_maximo BETWEEN 2 AND 20),
    estado         VARCHAR(20) NOT NULL DEFAULT 'abierto'
                   CHECK (estado IN ('abierto', 'lleno', 'cancelado', 'finalizado')),
    creado_en      TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE grupos.inscripciones (
    grupo_id          INT NOT NULL REFERENCES grupos.grupos(id) ON DELETE CASCADE,
    usuario_id        INT NOT NULL,
    usuario_nombre    VARCHAR(100) NOT NULL,
    fecha_inscripcion TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (grupo_id, usuario_id)   -- impide inscribirse dos veces
);

-- Materias de ejemplo (cambien los códigos por los reales del SIA si quieren)
INSERT INTO grupos.materias (codigo, nombre) VALUES
    ('CALC-DIF', 'Cálculo Diferencial'),
    ('CALC-INT', 'Cálculo Integral'),
    ('ALG-LIN',  'Álgebra Lineal'),
    ('PROG-1',   'Fundamentos de Programación'),
    ('FIS-MEC',  'Física Mecánica'),
    ('PROB-EST', 'Probabilidad y Estadística');