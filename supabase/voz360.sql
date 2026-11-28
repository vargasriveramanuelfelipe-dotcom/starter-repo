-- Tabla de usuarios
CREATE TABLE users (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    role VARCHAR(50) NOT NULL
);

-- Tabla de fotografías
CREATE TABLE photos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    photo_url TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Tabla de reportes
CREATE TABLE reports (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    description TEXT NOT NULL,
    user_id BIGINT NOT NULL,
    photo_id BIGINT,

    CONSTRAINT fk_reports_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_reports_photo
        FOREIGN KEY (photo_id)
        REFERENCES photos(id)
        ON DELETE SET NULL
);

-- Índices para optimizar las consultas
CREATE INDEX idx_reports_user_id ON reports(user_id);
CREATE INDEX idx_reports_photo_id ON reports(photo_id);