-- =============================================================================
-- Carpooling UAL - Datos de desarrollo
-- -----------------------------------------------------------------------------
-- Datos ficticios para probar el esquema en local. No usar en producción.
-- Todos los usuarios tienen la contraseña "carpooling" (hash bcrypt, compatible
-- con la librería bcrypt de Node.js).
-- Coordenadas en orden (longitud, latitud), SRID 4326.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- Usuarios y perfiles
-- -----------------------------------------------------------------------------
-- Todos con la misma contraseña (carpooling, hash bcrypt) y con el correo ya
-- verificado (pueden iniciar sesión sin código): se escriben una sola vez
INSERT INTO users (id, first_name, last_name, email, password_hash, time_tolerance_min, email_verified_at, terms_accepted_at, phone, phone_verified_at, avatar_key, bio, pref_conversation, pref_music, pref_smoking, pref_pets)
SELECT seed.id::uuid, seed.first_name, seed.last_name, seed.email,
       crypt('carpooling', gen_salt('bf', 10)), seed.tolerance, now(),
       CASE WHEN seed.accepted_terms THEN date_trunc('milliseconds', now()) ELSE NULL END,
       seed.phone,
       CASE WHEN seed.phone_verified THEN now() ELSE NULL END,
       seed.avatar_key, seed.bio,
       seed.pref_conversation::conversation_preference,
       seed.pref_music::music_preference,
       seed.pref_smoking::smoking_preference,
       seed.pref_pets::pets_preference
  FROM (VALUES
    ('00000000-0000-4000-8000-000000000001', 'Admin', 'UAL',            'admin@ual.es', 15, false, NULL,           false, NULL,         NULL,                                                                NULL,      NULL,   NULL, NULL),
    ('00000000-0000-4000-8000-000000000002', 'Lucía', 'Cortés Martín',  'lucia@ual.es', 10, true,  '+34600111222', true,  'melena',     'Conductora habitual desde Roquetas de Mar al campus de La Cañada.', 'chatty',  'soft', 'no', 'small_carrier'),
    ('00000000-0000-4000-8000-000000000003', 'Mario', 'López Ruiz',     'mario@ual.es', 20, true,  '+34600333444', false, 'cabello-castano', 'Estudiante en el campus de la UAL. Puntual en las paradas.',        'quiet',   'any',  'no', 'none'),
    ('00000000-0000-4000-8000-000000000004', 'Sara',  'Gil Moreno',     'sara@ual.es',  15, true,  NULL,           false, NULL,         NULL,                                                                'depends', 'soft', 'no', NULL)
  ) AS seed (id, first_name, last_name, email, tolerance, accepted_terms, phone, phone_verified, avatar_key, bio, pref_conversation, pref_music, pref_smoking, pref_pets);

INSERT INTO user_consents (user_id, type, document_version, action, source, recorded_at, fingerprint)
SELECT u.id,
       c.type,
       '1.0',
       'granted',
       'registration',
       u.terms_accepted_at,
       encode(
         sha256(
           convert_to(
             u.id::text
             || '|' || c.type::text
             || '|1.0|granted|'
             || to_char(
                  u.terms_accepted_at AT TIME ZONE 'UTC',
                  'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
                ),
             'UTF8'
           )
         ),
         'hex'
       )
  FROM users u
 CROSS JOIN (
   VALUES ('terms'::consent_type), ('privacy'::consent_type)
 ) AS c(type)
 WHERE u.terms_accepted_at IS NOT NULL;

-- El administrador principal: gestiona a los demás administradores
INSERT INTO admin_profiles (user_id, is_principal) VALUES
  ('00000000-0000-4000-8000-000000000001', true);

-- Sara tiene los dos perfiles: conduce algunos días y otros va de pasajera
INSERT INTO driver_profiles (user_id, average_rating, rating_count, has_license_declared, license_declared_at) VALUES
  ('00000000-0000-4000-8000-000000000002', 4.80, 5, true, now() - interval '30 days'),
  ('00000000-0000-4000-8000-000000000004', NULL, 0, true, now() - interval '2 days');

INSERT INTO passenger_profiles (user_id, average_rating, rating_count, has_high_priority) VALUES
  ('00000000-0000-4000-8000-000000000002', NULL, 0, false),
  ('00000000-0000-4000-8000-000000000003', 4.50, 4, false),
  ('00000000-0000-4000-8000-000000000004', NULL, 0, true);

-- -----------------------------------------------------------------------------
-- Vehículos
-- -----------------------------------------------------------------------------
INSERT INTO vehicles (id, driver_id, plate, brand, model, color, engine, capacity) VALUES
  ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000002', '1234BCD', 'Seat', 'Ibiza', 'blue', 'hybrid', 4),
  ('00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000004', '5678DFG', 'Renault', 'Clio', 'grey', 'other', 3);

-- -----------------------------------------------------------------------------
-- Viajes hacia el campus de la UAL (La Cañada, Almería). El destino es el punto
-- exacto del Parking P1 (Sur): a más de 75 m la app no lo reconoce como campus
-- y lo trata como la casa del conductor (sin su nombre ni el trazado)
-- -----------------------------------------------------------------------------
INSERT INTO trips (id, driver_id, vehicle_id, origin, destination, origin_name, destination_name, departure_at, offered_seats, available_seats, max_detour_min, status) VALUES
  -- Roquetas de Mar -> UAL, mañana a las 08:00 (hora peninsular)
  ('00000000-0000-4000-8000-000000000201',
   '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000101',
   ST_SetSRID(ST_MakePoint(-2.6147, 36.7642), 4326)::geography,
   ST_SetSRID(ST_MakePoint(-2.401719, 36.828856), 4326)::geography,
   'Roquetas de Mar', 'Campus UAL · Parking P1 (Sur)',
   (current_date + 1 + time '08:00') AT TIME ZONE 'Europe/Madrid',
   3, 2, 10, 'confirmed'),
  -- Almería centro -> UAL, mañana a las 09:30
  ('00000000-0000-4000-8000-000000000202',
   '00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000102',
   ST_SetSRID(ST_MakePoint(-2.4597, 36.8381), 4326)::geography,
   ST_SetSRID(ST_MakePoint(-2.401719, 36.828856), 4326)::geography,
   'Almería centro', 'Campus UAL · Parking P1 (Sur)',
   (current_date + 1 + time '09:30') AT TIME ZONE 'Europe/Madrid',
   3, 3, 5, 'published');

-- Rutas de los viajes. En la app las calcula OSRM al publicar; aquí se
-- estiman como el plan B del backend (route-plan.ts): línea recta entre el
-- origen y el destino por un factor de rodeo de 1,3, a 50 km/h
INSERT INTO routes (trip_id, distance_km, direct_distance_km, duration_min, direct_duration_min, geometry, source)
SELECT id,
       round((ST_Distance(origin, destination) / 1000 * 1.3)::numeric, 2),
       round((ST_Distance(origin, destination) / 1000 * 1.3)::numeric, 2),
       greatest(1, round(ST_Distance(origin, destination) / 1000 * 1.3 / 50 * 60)),
       greatest(1, round(ST_Distance(origin, destination) / 1000 * 1.3 / 50 * 60)),
       ST_MakeLine(origin::geometry, destination::geometry)::geography,
       'estimated'
FROM trips;

-- -----------------------------------------------------------------------------
-- Solicitudes
-- -----------------------------------------------------------------------------
-- Una plaza aceptada lleva su código de recogida (lo genera la API al aceptar;
-- sin él, «En curso» no le enseña el código al pasajero)
-- Con su recogida, como las pide la app al ir al campus: sin ella, el pasajero
-- no ve su trayecto (ni en el detalle ni en el enlace de «Compartir viaje»)
INSERT INTO requests (id, trip_id, passenger_id, is_priority, status, board_code, direction, pickup_location, pickup_name) VALUES
  -- Mario ya tiene plaza en el viaje de Lucía (por eso quedan 2 de 3)
  ('00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000201',
   '00000000-0000-4000-8000-000000000003', false, 'accepted', '4821', 'to-campus',
   ST_SetSRID(ST_MakePoint(-2.5728, 36.8143), 4326)::geography, 'Aguadulce'),
  -- Mario también ha pedido plaza en el de Sara, pendiente de respuesta
  ('00000000-0000-4000-8000-000000000302', '00000000-0000-4000-8000-000000000202',
   '00000000-0000-4000-8000-000000000003', false, 'pending', NULL, 'to-campus',
   ST_SetSRID(ST_MakePoint(-2.4505, 36.8365), 4326)::geography, 'Avenida de Cabo de Gata');

-- -----------------------------------------------------------------------------
-- Eventos (formato provisional, DP-05)
-- -----------------------------------------------------------------------------
INSERT INTO events (id, source_entity_id, type, payload) VALUES
  (gen_random_uuid(), '00000000-0000-4000-8000-000000000201', 'trip.published',   '{"offeredSeats": 3}'),
  (gen_random_uuid(), '00000000-0000-4000-8000-000000000301', 'request.created',  '{"tripId": "00000000-0000-4000-8000-000000000201"}'),
  (gen_random_uuid(), '00000000-0000-4000-8000-000000000301', 'request.accepted', '{"availableSeats": 2}'),
  (gen_random_uuid(), '00000000-0000-4000-8000-000000000201', 'trip.confirmed',   '{}');

-- Los escenarios S0-S5 ya no van aquí: los crea la migración
-- 1798500000000-AddReferenceScenarios, también fuera de desarrollo.
