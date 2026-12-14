// Tipos de evento que la plataforma registra para el Gemelo Digital (RNF-08).
// Formato "entidad.acción", en pasado: cuentan algo que YA ha ocurrido
export type DomainEventType =
  // Usuarios (tabla de entidades del Gemelo Digital: registro y perfiles)
  | 'user.registered'
  | 'user.email_verified'
  | 'user.phone_verified'
  | 'user.deactivated'
  // Un administrador inhabilita o rehabilita la cuenta (RF-25)
  | 'user.disabled'
  | 'user.enabled'
  | 'user.profile_activated'
  | 'user.profile_deactivated'
  // Pasa a ser el administrador principal (npm run set-principal-admin)
  | 'user.principal_admin_assigned'
  // Un administrador activa o quita el doble factor de su cuenta
  | 'user.totp_enabled'
  | 'user.totp_disabled'
  // Cambia los datos de su cuenta (nombre, teléfono o tolerancia horaria)
  | 'user.updated'
  // Cambia el modo con el que viaja (pasajero o conductor)
  | 'user.active_mode_changed'
  // Consentimientos (RGPD: condiciones, privacidad y ubicación)
  | 'consent.granted'
  | 'consent.revoked'
  // Viajes. confirmed: primera solicitud aceptada; reopened: vuelve a
  // publicado porque se han cancelado todas las aceptadas
  | 'trip.published'
  | 'trip.updated'
  | 'trip.confirmed'
  | 'trip.reopened'
  | 'trip.started'
  | 'trip.finished'
  | 'trip.cancelled'
  // Sin pasajeros al llegar el corte (10 min antes de la salida): se cierra
  | 'trip.expired'
  // Cancelación tardía (conductor a menos de 20 min y pasajero a menos de 10): para
  // medir la fiabilidad de los conductores (escenario S5)
  | 'trip.cancelled_late'
  // Un administrador perdona las cancelaciones tardías (levanta la suspensión)
  | 'late_cancellation.waived'
  // Posición del conductor durante el viaje (seguimiento real, RF-12): el
  // "cambio de posición" con el que se sincroniza el Gemelo Digital (RNF-07)
  | 'trip.position_updated'
  // Un pasajero comparte el viaje en directo con alguien de su confianza, o
  // deja de hacerlo (sin el enlace: minimización)
  | 'trip_share.created'
  | 'trip_share.revoked'
  // Un administrador acepta o descarta una sugerencia del gemelo (sale de la
  // simulación diaria; aceptarla cambia un ajuste)
  | 'twin_suggestion.accepted'
  | 'twin_suggestion.dismissed'
  // Solicitudes de plaza
  | 'request.created'
  | 'request.accepted'
  | 'request.rejected'
  | 'request.cancelled'
  | 'request.expired'
  | 'request.boarded'
  | 'request.completed'
  // Incidencias (RF-23, CU-12)
  | 'chat_message.sent'
  | 'incident.reported'
  | 'incident.review_started'
  | 'incident.review_released'
  | 'incident.reviewed'
  | 'coverage.gap_reported'
  // Reseñas y reputación (RF-22, doble ciego)
  | 'review.created'
  | 'review.published'
  // Simulación de escenarios (RF-15, CU-09)
  | 'simulation.requested'
  | 'simulation.finished'
  | 'simulation.failed'
  | 'simulation.cancelled'
  // Catálogos del panel (marcas, colores, preferencias…): alta, cambio y baja
  // de un elemento, con el catálogo, su clave y el administrador
  | 'catalog.item_created'
  | 'catalog.item_updated'
  | 'catalog.item_deactivated'
  // Centro de ayuda: cambios del panel en las preguntas frecuentes y sus
  // temas, con el administrador
  | 'faq.created'
  | 'faq.updated'
  | 'faq.published'
  | 'faq.unpublished'
  | 'faq.deleted'
  | 'faq_topic.updated'
  // Documentos legales: una versión nueva de las condiciones o la política
  | 'legal_document.published';
