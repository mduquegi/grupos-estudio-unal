#!/usr/bin/env bash
# =====================================================================
#  Pruebas automatizadas de la API — Grupos de Estudio UNAL
#
#  Uso (con los contenedores corriendo):
#      bash pruebas/pruebas-api.sh
#
#  Todas las peticiones pasan por Nginx (puerto 8080), igual que el
#  navegador. Cada ejecución crea usuarios nuevos, así que se puede
#  correr cuantas veces se quiera.
# =====================================================================

BASE="${BASE_URL:-http://localhost:8080}/api"
SUFIJO=$(date +%s)
CLAVE="secreta123"
FECHA_FUTURA=$(date -d "+7 days" +%Y-%m-%d)
PASARON=0
FALLARON=0

# ---------- Utilidades ----------

# pedir METODO RUTA [TOKEN] [CUERPO_JSON]  → deja el resultado en CODIGO y CUERPO
pedir() {
  local metodo=$1 ruta=$2 token=$3 datos=$4
  local args=(-s -w "\n%{http_code}" -X "$metodo" "$BASE$ruta" -H "Content-Type: application/json")
  [ -n "$token" ] && args+=(-H "Authorization: Bearer $token")
  [ -n "$datos" ] && args+=(-d "$datos")
  local respuesta
  respuesta=$(curl "${args[@]}")
  CODIGO=$(printf '%s' "$respuesta" | tail -n1)
  CUERPO=$(printf '%s' "$respuesta" | sed '$d')
}

# verificar ID "descripción" CODIGO_ESPERADO [TEXTO]
#   TEXTO     → la respuesta debe contenerlo
#   !TEXTO    → la respuesta NO debe contenerlo
verificar() {
  local id=$1 desc=$2 esperado=$3 texto=$4 ok=1
  [ "$CODIGO" = "$esperado" ] || ok=0
  if [ -n "$texto" ]; then
    if [ "${texto:0:1}" = "!" ]; then
      grep -qF -- "${texto:1}" <<<"$CUERPO" && ok=0
    else
      grep -qF -- "$texto" <<<"$CUERPO" || ok=0
    fi
  fi
  if [ $ok = 1 ]; then
    PASARON=$((PASARON + 1))
    printf "  [OK]    %-7s %s (%s)\n" "$id" "$desc" "$CODIGO"
  else
    FALLARON=$((FALLARON + 1))
    printf "  [FALLA] %-7s %s\n          esperado %s, obtenido %s: %s\n" "$id" "$desc" "$esperado" "$CODIGO" "$CUERPO"
  fi
}

extraer_token() { sed -E 's/.*"token":"([^"]+)".*/\1/' <<<"$CUERPO"; }
extraer_id()    { sed -E 's/^\{"id":([0-9]+).*/\1/' <<<"$CUERPO"; }

# registrar_y_entrar NOMBRE CORREO → imprime el token
registrar_y_entrar() {
  pedir POST /usuarios/registro "" "{\"nombre\":\"$1\",\"correo\":\"$2\",\"password\":\"$CLAVE\"}"
  pedir POST /usuarios/login "" "{\"correo\":\"$2\",\"password\":\"$CLAVE\"}"
  extraer_token
}

echo "Pruebas de la API en $BASE (ejecución $SUFIJO)"

# =====================================================================
echo; echo "1. Infraestructura"
# =====================================================================
pedir GET /usuarios/salud
verificar INF-01 "ms-usuarios responde a través de Nginx" 200 '"estado":"ok"'

pedir GET /grupos/salud
verificar INF-02 "ms-grupos responde a través de Nginx" 200 '"estado":"ok"'

CODIGO=$(curl -s -o /dev/null -w "%{http_code}" --max-time 3 http://localhost:3001/api/usuarios/salud)
CUERPO=""
verificar INF-03 "ms-usuarios NO es accesible directamente (puerto 3001)" 000

CODIGO=$(curl -s -o /dev/null -w "%{http_code}" --max-time 3 http://localhost:3002/api/grupos/salud)
verificar INF-04 "ms-grupos NO es accesible directamente (puerto 3002)" 000

# =====================================================================
echo; echo "2. Microservicio de usuarios"
# =====================================================================
CORREO_A="ana.$SUFIJO@unal.edu.co"

pedir POST /usuarios/registro "" "{\"nombre\":\"Ana Prueba\",\"correo\":\"$CORREO_A\",\"password\":\"$CLAVE\"}"
verificar USU-01 "Registro con correo UNAL válido" 201 '"correo"'
verificar USU-01b "La respuesta del registro no expone la contraseña" 201 '!password'

pedir POST /usuarios/registro "" "{\"nombre\":\"Ana Prueba\",\"correo\":\"$CORREO_A\",\"password\":\"$CLAVE\"}"
verificar USU-02 "Registro con correo ya registrado" 409 "ya está registrado"

pedir POST /usuarios/registro "" "{\"nombre\":\"Juan\",\"correo\":\"juan.$SUFIJO@gmail.com\",\"password\":\"$CLAVE\"}"
verificar USU-03 "Registro con correo que no es UNAL" 400 "@unal.edu.co"

pedir POST /usuarios/registro "" "{\"nombre\":\"Juan\",\"correo\":\"juan.$SUFIJO@unal.edu.co\",\"password\":\"123\"}"
verificar USU-04 "Registro con contraseña de menos de 8 caracteres" 400 "8 caracteres"

pedir POST /usuarios/registro "" "{\"correo\":\"sin.nombre.$SUFIJO@unal.edu.co\"}"
verificar USU-05 "Registro con campos obligatorios faltantes" 400 "obligatorios"

pedir POST /usuarios/login "" "{\"correo\":\"$CORREO_A\",\"password\":\"$CLAVE\"}"
verificar USU-06 "Inicio de sesión correcto entrega un token" 200 '"token"'
TOKEN_A=$(extraer_token)

pedir POST /usuarios/login "" "{\"correo\":\"$CORREO_A\",\"password\":\"incorrecta\"}"
verificar USU-07 "Inicio de sesión con contraseña incorrecta" 401 "incorrectos"

pedir POST /usuarios/login "" "{\"correo\":\"no.existe.$SUFIJO@unal.edu.co\",\"password\":\"$CLAVE\"}"
verificar USU-08 "Correo inexistente: mismo mensaje que clave incorrecta" 401 "Correo o contraseña incorrectos"

pedir POST /usuarios/login "" "{\"correo\":\"' OR '1'='1\",\"password\":\"' OR '1'='1\"}"
verificar USU-09 "Intento de inyección SQL en el inicio de sesión" 401 "incorrectos"

pedir GET /usuarios/perfil "$TOKEN_A"
verificar USU-10 "Perfil con token válido" 200 "$CORREO_A"

pedir GET /usuarios/perfil
verificar USU-11 "Perfil sin token" 401 "Debes iniciar sesión"

pedir GET /usuarios/perfil "${TOKEN_A}alterado"
verificar USU-12 "Perfil con token alterado" 401 "inválido"

HASH=$(docker compose exec -T db psql -U app -d grupos_unal -tAc \
  "SELECT password_hash FROM usuarios.usuarios WHERE correo = '$CORREO_A'" 2>/dev/null | tr -d '\r')
CODIGO=$([ "${HASH:0:4}" = '$2a$' ] || [ "${HASH:0:4}" = '$2b$' ] && echo hash || echo "texto:$HASH")
CUERPO=""
verificar USU-13 "La contraseña se guarda como hash bcrypt en la BD" hash

# =====================================================================
echo; echo "3. Microservicio de grupos"
# =====================================================================
TOKEN_B=$(registrar_y_entrar "Luis Prueba" "luis.$SUFIJO@unal.edu.co")
TOKEN_C=$(registrar_y_entrar "Sofia Prueba" "sofia.$SUFIJO@unal.edu.co")
TEMA="Parcial de prueba $SUFIJO"

pedir GET /grupos
verificar GRU-01 "Buscar grupos sin token" 401 "Debes iniciar sesión"

pedir GET /grupos/materias "$TOKEN_A"
verificar GRU-02 "Listar materias" 200 "CALC-DIF"

pedir POST /grupos "$TOKEN_A" '{"materia_id":1,"tema":"Viejo","fecha_hora":"2024-01-01T10:00:00-05:00","modalidad":"presencial","lugar_o_enlace":"Biblioteca","cupo_maximo":2}'
verificar GRU-03 "Crear grupo con fecha pasada" 400 "futura"

pedir POST /grupos "$TOKEN_A" "{\"materia_id\":1,\"tema\":\"X\",\"fecha_hora\":\"${FECHA_FUTURA}T16:00:00-05:00\",\"modalidad\":\"presencial\",\"lugar_o_enlace\":\"Biblioteca\",\"cupo_maximo\":1}"
verificar GRU-04 "Crear grupo con cupo menor a 2" 400 "entre 2 y 20"

pedir POST /grupos "$TOKEN_A" "{\"materia_id\":1,\"tema\":\"X\",\"fecha_hora\":\"${FECHA_FUTURA}T16:00:00-05:00\",\"modalidad\":\"a distancia\",\"lugar_o_enlace\":\"Biblioteca\",\"cupo_maximo\":4}"
verificar GRU-05 "Crear grupo con modalidad inválida" 400 "Modalidad inválida"

pedir POST /grupos "$TOKEN_A" "{\"materia_id\":9999,\"tema\":\"X\",\"fecha_hora\":\"${FECHA_FUTURA}T16:00:00-05:00\",\"modalidad\":\"presencial\",\"lugar_o_enlace\":\"Biblioteca\",\"cupo_maximo\":4}"
verificar GRU-06 "Crear grupo con materia inexistente" 400 "no existe"

pedir POST /grupos "$TOKEN_A" "{\"materia_id\":1,\"tema\":\"$TEMA\",\"fecha_hora\":\"${FECHA_FUTURA}T16:00:00-05:00\",\"modalidad\":\"presencial\",\"lugar_o_enlace\":\"Biblioteca Central\",\"cupo_maximo\":2}"
verificar GRU-07 "Crear grupo válido: el creador queda inscrito" 201 '"inscritos":1'
ID_GRUPO=$(extraer_id)

pedir GET "/grupos/$ID_GRUPO" "$TOKEN_A"
verificar GRU-08 "Detalle del grupo con integrantes" 200 '"integrantes"'

pedir GET /grupos/abc "$TOKEN_A"
verificar GRU-09 "Detalle con id no numérico" 400 "inválido"

pedir GET /grupos/999999 "$TOKEN_A"
verificar GRU-10 "Detalle de grupo inexistente" 404 "no existe"

pedir GET "/grupos?materia=1&fecha=$FECHA_FUTURA" "$TOKEN_C"
verificar GRU-11 "Buscar por materia y día encuentra el grupo" 200 "$TEMA"

pedir GET "/grupos?materia=1&modalidad=virtual" "$TOKEN_C"
verificar GRU-12 "Filtro de modalidad excluye grupos presenciales" 200 "!$TEMA"

pedir POST "/grupos/$ID_GRUPO/unirse" "$TOKEN_B"
verificar GRU-13 "Unirse completa el cupo: estado lleno" 200 '"estado":"lleno"'

pedir POST "/grupos/$ID_GRUPO/unirse" "$TOKEN_C"
verificar GRU-14 "Unirse a un grupo lleno" 409 "lleno"

pedir POST "/grupos/$ID_GRUPO/unirse" "$TOKEN_B"
verificar GRU-15 "Unirse dos veces al mismo grupo" 409 "Ya estás inscrito"

pedir DELETE "/grupos/$ID_GRUPO/salir" "$TOKEN_A"
verificar GRU-16 "El creador intenta salirse" 400 "creador"

pedir DELETE "/grupos/$ID_GRUPO/salir" "$TOKEN_C"
verificar GRU-17 "Salirse de un grupo sin estar inscrito" 404 "No estás inscrito"

pedir DELETE "/grupos/$ID_GRUPO/salir" "$TOKEN_B"
verificar GRU-18 "Salirse libera el cupo: estado abierto" 200 '"estado":"abierto"'

pedir GET /grupos/mios "$TOKEN_A"
verificar GRU-19 "Mis grupos marca los creados por mí" 200 '"es_creador":true'

pedir DELETE "/grupos/$ID_GRUPO" "$TOKEN_C"
verificar GRU-20 "Cancelar un grupo ajeno" 403 "Solo el creador"

pedir DELETE "/grupos/$ID_GRUPO" "$TOKEN_A"
verificar GRU-21 "El creador cancela su grupo" 200 "cancelado"

pedir DELETE "/grupos/$ID_GRUPO" "$TOKEN_A"
verificar GRU-22 "Cancelar un grupo ya cancelado" 400 "ya estaba cancelado"

pedir POST "/grupos/$ID_GRUPO/unirse" "$TOKEN_C"
verificar GRU-23 "Unirse a un grupo cancelado" 400 "cancelado"

pedir GET "/grupos?materia=1" "$TOKEN_C"
verificar GRU-24 "Un grupo cancelado ya no aparece en el buscador" 200 "!$TEMA"

pedir GET "/grupos?materia=1%20OR%201=1" "$TOKEN_C"
verificar GRU-25 "Filtro de materia con texto malicioso" 400 "Materia inválida"

pedir GET "/grupos?fecha=no-es-fecha" "$TOKEN_C"
verificar GRU-26 "Filtro de fecha con formato inválido" 400 "Fecha inválida"

pedir GET "/grupos?fecha=2026-02-30" "$TOKEN_C"
verificar GRU-27 "Filtro de fecha que no existe en el calendario" 400 "Fecha inválida"

pedir GET "/grupos?modalidad=hibrida" "$TOKEN_C"
verificar GRU-28 "Filtro de modalidad con valor no permitido" 400 "Modalidad inválida"

# =====================================================================
echo; echo "4. Concurrencia: 10 personas por los últimos 2 cupos"
# =====================================================================
pedir POST /grupos "$TOKEN_A" "{\"materia_id\":3,\"tema\":\"Concurrencia $SUFIJO\",\"fecha_hora\":\"${FECHA_FUTURA}T10:00:00-05:00\",\"modalidad\":\"virtual\",\"lugar_o_enlace\":\"meet.google.com/abc-defg-hij\",\"cupo_maximo\":3}"
ID_CONC=$(extraer_id)

TOKENS=()
for i in $(seq 1 10); do
  TOKENS+=("$(registrar_y_entrar "Estudiante $i" "est$i.$SUFIJO@unal.edu.co")")
done

TEMPORAL=$(mktemp -d)
for i in $(seq 0 9); do
  curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/grupos/$ID_CONC/unirse" \
    -H "Authorization: Bearer ${TOKENS[$i]}" > "$TEMPORAL/$i" &
done
wait

EXITOS=$(cat "$TEMPORAL"/* | grep -o 200 | wc -l)
LLENOS=$(cat "$TEMPORAL"/* | grep -o 409 | wc -l)
rm -rf "$TEMPORAL"

pedir GET "/grupos/$ID_CONC" "$TOKEN_A"
INSCRITOS=$(sed -E 's/.*"inscritos":([0-9]+).*/\1/' <<<"$CUERPO")

CODIGO="$EXITOS-$LLENOS-$INSCRITOS"; CUERPO=""
verificar CON-01 "10 solicitudes simultáneas: 2 aceptadas, 8 rechazadas, 3 inscritos" "2-8-3"
echo "          (aceptadas: $EXITOS, rechazadas por cupo: $LLENOS, inscritos finales: $INSCRITOS)"

pedir DELETE "/grupos/$ID_CONC" "$TOKEN_A"   # limpieza: no deja el grupo visible

# =====================================================================
echo
echo "Resultado: $PASARON pasaron, $FALLARON fallaron, $((PASARON + FALLARON)) en total"
[ "$FALLARON" -eq 0 ]
