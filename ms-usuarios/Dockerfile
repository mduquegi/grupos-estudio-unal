# 1. Imagen base: Linux pequeño con Node ya instalado
FROM node:24-alpine

# 2. Carpeta de trabajo dentro del contenedor
WORKDIR /app

# 3. Primero solo los package.json (para aprovechar la caché de Docker)
COPY package*.json ./
RUN npm install --omit=dev

# 4. Después el código
COPY src ./src

EXPOSE 3001
CMD ["node", "src/index.js"]