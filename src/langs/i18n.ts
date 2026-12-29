export type SupportedLanguage = 'en' | 'es' | 'fr' | 'pt';

export const DEFAULT_LOCALE: SupportedLanguage = 'en';
export const SUPPORTED_LOCALES: readonly SupportedLanguage[] = ['en', 'es', 'fr', 'pt'];

const messages: Record<SupportedLanguage, Record<string, string>> = {
  en: {
    // Auth & API messages
    registered: 'User registered successfully',
    emailAlreadyExists: 'This email address is already in use.',
    usernameAlreadyExists: 'This username is already in use.',
    login: 'Login successful',
    invalidCredentials: 'Invalid credentials',
    otpSent: 'Verification code sent',
    otpEmailSubject: 'Work Visa Connect verification code',
    otpEmailBody: 'Your verification code is {code}',
    otpRateLimit: 'Wait {seconds} seconds before requesting another code.',
    otpDisabled: 'OTP verification is disabled',
    passwordResetRequestAccepted: 'If an account matches that email, a reset link will be sent shortly.',
    passwordResetEmailSubject: 'Reset your Work Visa Connect password',
    passwordResetEmailBody: 'Use this link to reset your password within 15 minutes: {url}',
    passwordResetUnavailable: 'Password recovery email is temporarily unavailable. Please try again later.',
    passwordResetSuccess: 'Your password has been updated successfully.',

    // Legacy payment report keys (kept for compatibility)
    paymentReportSubject: 'Work Visa Connect payment confirmation',
    paymentReportTitle: 'Payment confirmed',
    paymentReportIntro: 'We received the payment for your work visa application.',
    paymentReportApplication: 'Application number',
    paymentReportDestination: 'Destination',
    paymentReportProgram: 'Program',
    paymentReportAmount: 'Amount paid',
    paymentReportDate: 'Payment date',
    paymentReportNextSteps: 'Your application is pending review. Sign in to your Work Visa Connect account to follow its status and any requested next steps.',
    paymentReportDisclaimer: 'This confirmation is not an immigration decision or a guarantee of eligibility.',
    paymentReportMissingData: 'Your application details are not available.',

    // Common email chrome
    emailSentTo: 'This email was sent to {{recipient}}.',
    emailTroubleWithButton: 'If the button does not work, copy and paste this link into your browser:',
    emailOpenPortal: 'Open applicant portal',
    emailSignIn: 'Sign in to your account',
    emailNotAvailable: 'Not available',
    emailFooterDisclaimer: 'Automated notification from {{projectName}}. Please do not reply directly to this message.',
    emailLabelApplication: 'Application number',
    emailLabelDestination: 'Destination',
    emailLabelProgram: 'Program',
    emailLabelAmount: 'Amount',
    emailLabelRefundedAmount: 'Refunded amount',
    emailLabelDate: 'Date',
    emailLabelDeadline: 'Payment deadline',
    emailLabelStatus: 'New status',
    emailLabelNotes: 'Notes',
    emailLabelRequirement: 'Requirement',
    emailLabelDetails: 'Details',
    emailLabelMessage: 'Message',

    // Application status labels for emails
    statusInReview: 'In review',
    statusNeedsAttention: 'Needs attention',
    statusApproved: 'Approved',
    statusRejected: 'Not approved',
    statusPendingPayment: 'Awaiting payment',
    statusPending: 'Awaiting review',
    statusCancelled: 'Cancelled',

    // OTP email
    emailOtpBadge: 'Verification',
    emailOtpSubject: '{{projectName}} — Verification code',
    emailOtpTitle: 'Verify your email address',
    emailOtpBody: 'Use the verification code below to confirm your email address and activate your account.',
    emailOtpExpiry: 'This code expires in {{minutes}} minutes.',
    emailOtpIgnore: 'If you did not request this code, you can safely ignore this email.',

    // Password reset email
    emailPasswordResetBadge: 'Security',
    emailPasswordResetSubject: '{{projectName}} — Reset your password',
    emailPasswordResetTitle: 'Reset your password',
    emailPasswordResetBody: 'We received a request to reset the password for your account. Click the button below to choose a new password.',
    emailPasswordResetCta: 'Reset password',
    emailPasswordResetExpiry: 'This link expires in {{minutes}} minutes and can only be used once.',
    emailPasswordResetIgnore: 'If you did not request a password reset, you can safely ignore this email.',

    // Password changed email
    emailPasswordChangedBadge: 'Security',
    emailPasswordChangedSubject: '{{projectName}} — Your password was updated',
    emailPasswordChangedTitle: 'Password updated successfully',
    emailPasswordChangedBody: 'The password for your account was recently changed. Existing sessions have been signed out for your security.',
    emailPasswordChangedWarning: 'If you did not make this change, reset your password immediately or contact support.',

    // Welcome email
    emailWelcomeBadge: 'Welcome',
    emailWelcomeSubject: 'Welcome to {{projectName}}',
    emailWelcomeTitle: 'Welcome, {{username}}',
    emailWelcomeBody: 'Your {{projectName}} account is ready. You can assess your profile, submit a work visa application, upload documents, and track your case from your portal.',
    emailWelcomeCta: 'Go to your portal',

    // Payment confirmed email
    emailPaymentConfirmedBadge: 'Payment',
    emailPaymentConfirmedSubject: '{{projectName}} — Payment confirmation ({{applicationNumber}})',
    emailPaymentConfirmedTitle: 'Payment confirmed',
    emailPaymentConfirmedBody: 'We received the payment for your work visa application. Your case is now awaiting review.',
    emailPaymentConfirmedNextSteps: 'Sign in to your portal to follow status updates, messages, and any requested next steps.',
    emailPaymentConfirmedDisclaimer: 'This confirmation is not an immigration decision or a guarantee of eligibility.',

    // Payment refunded email
    emailPaymentRefundedBadge: 'Refund',
    emailPaymentRefundedSubject: '{{projectName}} — Payment refunded ({{applicationNumber}})',
    emailPaymentRefundedTitle: 'Refund processed',
    emailPaymentRefundedBody: 'A refund has been processed for your work visa application. Depending on your bank, it may take several business days to appear.',

    // Application submitted email
    emailAppSubmittedBadge: 'Application',
    emailAppSubmittedSubject: '{{projectName}} — Application received ({{applicationNumber}})',
    emailAppSubmittedTitle: 'Application received',
    emailAppSubmittedBody: 'Your work visa application has been submitted and is awaiting payment to enter review.',
    emailAppSubmittedNextSteps: 'Complete payment before the deadline below to keep your application active.',
    emailAppSubmittedCta: 'Complete payment',

    // Application expired email
    emailAppExpiredBadge: 'Application',
    emailAppExpiredSubject: '{{projectName}} — Payment deadline expired ({{applicationNumber}})',
    emailAppExpiredTitle: 'Payment deadline passed',
    emailAppExpiredBody: 'The payment deadline for your work visa application has passed, so this application has been cancelled.',
    emailAppExpiredNextSteps: 'You can start a new application anytime from your portal.',

    // Application status changed email
    emailStatusChangedBadge: 'Case update',
    emailStatusChangedSubject: '{{projectName}} — Case status updated ({{applicationNumber}})',
    emailStatusChangedTitle: 'Your case status has been updated',
    emailStatusChangedBody: 'There is an update on your work visa application {{applicationNumber}}. Review the latest status below and sign in for full details.',
    emailStatusChangedNeedsAttention: 'Our team needs additional information or action from you. Please check your portal as soon as possible.',
    emailStatusChangedApproved: 'Congratulations! Your case has been marked as approved in the portal. Sign in to review the next instructions from your team.',
    emailStatusChangedRejected: 'Your case could not be approved at this stage. Sign in to your portal to review messages and feedback from our team.',

    // New message email
    emailNewMessageBadge: 'Message',
    emailNewMessageSubject: '{{projectName}} — New message on case {{applicationNumber}}',
    emailNewMessageTitle: 'You have a new message',
    emailNewMessageBody: 'Our review team sent a new message regarding your work visa application {{applicationNumber}}.',
    emailNewMessageCta: 'View message in portal',

    // Appointment email
    emailAppointmentBadge: 'Appointment',
    emailAppointmentSubjectScheduled: '{{projectName}} — Appointment scheduled ({{applicationNumber}})',
    emailAppointmentSubjectRescheduled: '{{projectName}} — Appointment rescheduled ({{applicationNumber}})',
    emailAppointmentTitleScheduled: 'Appointment scheduled',
    emailAppointmentTitleRescheduled: 'Appointment rescheduled',
    emailAppointmentBodyScheduled: 'An appointment has been scheduled for your work visa application {{applicationNumber}}.',
    emailAppointmentBodyRescheduled: 'The appointment for your work visa application {{applicationNumber}} has been updated to a new date and time.',

    // Requirement added email
    emailRequirementBadge: 'Action required',
    emailRequirementSubject: '{{projectName}} — New requirement ({{applicationNumber}})',
    emailRequirementTitle: 'New requirement requested',
    emailRequirementBody: 'Our team added a new requirement to your work visa application {{applicationNumber}}. Sign in to your portal to review the details.',

    // Account access changed email
    emailAccessBadge: 'Account',
    emailAccessBlockedSubject: '{{projectName}} — Account access suspended',
    emailAccessBlockedTitle: 'Your account has been suspended',
    emailAccessBlockedBody: 'Access to your {{projectName}} account has been suspended by an administrator. If you believe this is a mistake, please contact support.',
    emailAccessUnblockedSubject: '{{projectName}} — Account access restored',
    emailAccessUnblockedTitle: 'Your account access has been restored',
    emailAccessUnblockedBody: 'Access to your {{projectName}} account has been restored. You can sign in again to manage your applications.'
  },
  es: {
    // Auth & API messages
    registered: 'Usuario registrado exitosamente',
    emailAlreadyExists: 'Este correo electrónico ya está registrado.',
    usernameAlreadyExists: 'Este nombre de usuario ya está en uso.',
    login: 'Inicio de sesión exitoso',
    invalidCredentials: 'Credenciales inválidas',
    otpSent: 'Código de verificación enviado',
    otpEmailSubject: 'Código de verificación de Work Visa Connect',
    otpEmailBody: 'Tu código de verificación es {code}',
    otpRateLimit: 'Espera {seconds} segundos antes de solicitar otro código.',
    otpDisabled: 'La verificación OTP está desactivada',
    passwordResetRequestAccepted: 'Si existe una cuenta con ese correo, recibirás un enlace para restablecer la contraseña.',
    passwordResetEmailSubject: 'Restablece tu contraseña de Work Visa Connect',
    passwordResetEmailBody: 'Usa este enlace para restablecer tu contraseña en los próximos 15 minutos: {url}',
    passwordResetUnavailable: 'El correo de recuperación no está disponible temporalmente. Inténtalo más tarde.',
    passwordResetSuccess: 'Tu contraseña se ha actualizado correctamente.',

    // Legacy payment report keys
    paymentReportSubject: 'Confirmación de pago de Work Visa Connect',
    paymentReportTitle: 'Pago confirmado',
    paymentReportIntro: 'Recibimos el pago de tu solicitud de visa de trabajo.',
    paymentReportApplication: 'Número de solicitud',
    paymentReportDestination: 'Destino',
    paymentReportProgram: 'Programa',
    paymentReportAmount: 'Importe pagado',
    paymentReportDate: 'Fecha de pago',
    paymentReportNextSteps: 'Tu solicitud está pendiente de revisión. Inicia sesión en Work Visa Connect para consultar su estado y los próximos pasos que se soliciten.',
    paymentReportDisclaimer: 'Esta confirmación no es una decisión migratoria ni garantiza la elegibilidad.',
    paymentReportMissingData: 'Los datos de tu solicitud no están disponibles.',

    // Common email chrome
    emailSentTo: 'Este correo fue enviado a {{recipient}}.',
    emailTroubleWithButton: 'Si el botón no funciona, copia y pega este enlace en tu navegador:',
    emailOpenPortal: 'Abrir portal del solicitante',
    emailSignIn: 'Iniciar sesión en tu cuenta',
    emailNotAvailable: 'No disponible',
    emailFooterDisclaimer: 'Notificación automática de {{projectName}}. Por favor no respondas directamente a este mensaje.',
    emailLabelApplication: 'Número de solicitud',
    emailLabelDestination: 'Destino',
    emailLabelProgram: 'Programa',
    emailLabelAmount: 'Importe',
    emailLabelRefundedAmount: 'Importe reembolsado',
    emailLabelDate: 'Fecha',
    emailLabelDeadline: 'Fecha límite de pago',
    emailLabelStatus: 'Nuevo estado',
    emailLabelNotes: 'Notas',
    emailLabelRequirement: 'Requisito',
    emailLabelDetails: 'Detalles',
    emailLabelMessage: 'Mensaje',

    // Application status labels
    statusInReview: 'En revisión',
    statusNeedsAttention: 'Requiere atención',
    statusApproved: 'Aprobada',
    statusRejected: 'No aprobada',
    statusPendingPayment: 'Pendiente de pago',
    statusPending: 'Pendiente de revisión',
    statusCancelled: 'Cancelada',

    // OTP email
    emailOtpBadge: 'Verificación',
    emailOtpSubject: '{{projectName}} — Código de verificación',
    emailOtpTitle: 'Verifica tu correo electrónico',
    emailOtpBody: 'Usa el siguiente código de verificación para confirmar tu correo y activar tu cuenta.',
    emailOtpExpiry: 'Este código vence en {{minutes}} minutos.',
    emailOtpIgnore: 'Si no solicitaste este código, puedes ignorar este correo.',

    // Password reset email
    emailPasswordResetBadge: 'Seguridad',
    emailPasswordResetSubject: '{{projectName}} — Restablece tu contraseña',
    emailPasswordResetTitle: 'Restablece tu contraseña',
    emailPasswordResetBody: 'Recibimos una solicitud para restablecer la contraseña de tu cuenta. Haz clic en el botón de abajo para elegir una nueva contraseña.',
    emailPasswordResetCta: 'Restablecer contraseña',
    emailPasswordResetExpiry: 'Este enlace vence en {{minutes}} minutos y solo puede utilizarse una vez.',
    emailPasswordResetIgnore: 'Si no solicitaste restablecer tu contraseña, puedes ignorar este correo.',

    // Password changed email
    emailPasswordChangedBadge: 'Seguridad',
    emailPasswordChangedSubject: '{{projectName}} — Tu contraseña fue actualizada',
    emailPasswordChangedTitle: 'Contraseña actualizada correctamente',
    emailPasswordChangedBody: 'La contraseña de tu cuenta fue modificada recientemente. Por seguridad, se cerraron tus sesiones activas.',
    emailPasswordChangedWarning: 'Si no realizaste este cambio, restablece tu contraseña de inmediato o contacta con soporte.',

    // Welcome email
    emailWelcomeBadge: 'Bienvenida',
    emailWelcomeSubject: 'Te damos la bienvenida a {{projectName}}',
    emailWelcomeTitle: 'Te damos la bienvenida, {{username}}',
    emailWelcomeBody: 'Tu cuenta en {{projectName}} ya está lista. Puedes evaluar tu perfil, enviar tu solicitud de visa de trabajo, subir documentos y seguir tu caso desde el portal.',
    emailWelcomeCta: 'Ir a tu portal',

    // Payment confirmed email
    emailPaymentConfirmedBadge: 'Pago',
    emailPaymentConfirmedSubject: '{{projectName}} — Confirmación de pago ({{applicationNumber}})',
    emailPaymentConfirmedTitle: 'Pago confirmado',
    emailPaymentConfirmedBody: 'Recibimos el pago de tu solicitud de visa de trabajo. Tu expediente quedó pendiente de revisión.',
    emailPaymentConfirmedNextSteps: 'Inicia sesión en tu portal para consultar el estado, mensajes y próximos pasos.',
    emailPaymentConfirmedDisclaimer: 'Esta confirmación no es una decisión migratoria ni garantiza la elegibilidad.',

    // Payment refunded email
    emailPaymentRefundedBadge: 'Reembolso',
    emailPaymentRefundedSubject: '{{projectName}} — Pago reembolsado ({{applicationNumber}})',
    emailPaymentRefundedTitle: 'Reembolso procesado',
    emailPaymentRefundedBody: 'Se procesó un reembolso para tu solicitud de visa de trabajo. Según tu banco, puede tardar varios días hábiles en reflejarse.',

    // Application submitted email
    emailAppSubmittedBadge: 'Solicitud',
    emailAppSubmittedSubject: '{{projectName}} — Solicitud recibida ({{applicationNumber}})',
    emailAppSubmittedTitle: 'Solicitud recibida',
    emailAppSubmittedBody: 'Tu solicitud de visa de trabajo fue enviada y está pendiente de pago para pasar a revisión.',
    emailAppSubmittedNextSteps: 'Completa el pago antes de la fecha límite para mantener tu solicitud activa.',
    emailAppSubmittedCta: 'Completar pago',

    // Application expired email
    emailAppExpiredBadge: 'Solicitud',
    emailAppExpiredSubject: '{{projectName}} — Plazo de pago vencido ({{applicationNumber}})',
    emailAppExpiredTitle: 'El plazo de pago ha vencido',
    emailAppExpiredBody: 'El plazo de pago de tu solicitud de visa de trabajo venció, por lo que esta solicitud fue cancelada.',
    emailAppExpiredNextSteps: 'Puedes iniciar una nueva solicitud cuando lo necesites desde tu portal.',

    // Application status changed email
    emailStatusChangedBadge: 'Actualización',
    emailStatusChangedSubject: '{{projectName}} — Estado actualizado ({{applicationNumber}})',
    emailStatusChangedTitle: 'El estado de tu caso fue actualizado',
    emailStatusChangedBody: 'Hay una actualización en tu solicitud de visa de trabajo {{applicationNumber}}. Consulta el nuevo estado abajo e inicia sesión para ver los detalles.',
    emailStatusChangedNeedsAttention: 'Nuestro equipo necesita información adicional o una acción de tu parte. Revisa tu portal lo antes posible.',
    emailStatusChangedApproved: '¡Felicidades! Tu caso fue marcado como aprobado en el portal. Inicia sesión para revisar las siguientes instrucciones de tu equipo.',
    emailStatusChangedRejected: 'Tu caso no pudo aprobarse en esta etapa. Inicia sesión en tu portal para revisar los mensajes y comentarios del equipo.',

    // New message email
    emailNewMessageBadge: 'Mensaje',
    emailNewMessageSubject: '{{projectName}} — Nuevo mensaje en tu caso {{applicationNumber}}',
    emailNewMessageTitle: 'Tienes un nuevo mensaje',
    emailNewMessageBody: 'Nuestro equipo envió un nuevo mensaje sobre tu solicitud de visa de trabajo {{applicationNumber}}.',
    emailNewMessageCta: 'Ver mensaje en el portal',

    // Appointment email
    emailAppointmentBadge: 'Cita',
    emailAppointmentSubjectScheduled: '{{projectName}} — Cita programada ({{applicationNumber}})',
    emailAppointmentSubjectRescheduled: '{{projectName}} — Cita reprogramada ({{applicationNumber}})',
    emailAppointmentTitleScheduled: 'Cita programada',
    emailAppointmentTitleRescheduled: 'Cita reprogramada',
    emailAppointmentBodyScheduled: 'Se ha programado una cita para tu solicitud de visa de trabajo {{applicationNumber}}.',
    emailAppointmentBodyRescheduled: 'La cita de tu solicitud de visa de trabajo {{applicationNumber}} fue actualizada a una nueva fecha y hora.',

    // Requirement added email
    emailRequirementBadge: 'Acción requerida',
    emailRequirementSubject: '{{projectName}} — Nuevo requisito ({{applicationNumber}})',
    emailRequirementTitle: 'Nuevo requisito solicitado',
    emailRequirementBody: 'Nuestro equipo agregó un nuevo requisito a tu solicitud de visa de trabajo {{applicationNumber}}. Inicia sesión en tu portal para revisar los detalles.',

    // Account access changed email
    emailAccessBadge: 'Cuenta',
    emailAccessBlockedSubject: '{{projectName}} — Acceso a tu cuenta suspendido',
    emailAccessBlockedTitle: 'Tu cuenta fue suspendida',
    emailAccessBlockedBody: 'El acceso a tu cuenta de {{projectName}} fue suspendido por un administrador. Si crees que se trata de un error, contacta con soporte.',
    emailAccessUnblockedSubject: '{{projectName}} — Acceso a tu cuenta restaurado',
    emailAccessUnblockedTitle: 'Se restauró el acceso a tu cuenta',
    emailAccessUnblockedBody: 'El acceso a tu cuenta de {{projectName}} fue restaurado. Ya puedes iniciar sesión nuevamente para gestionar tus solicitudes.'
  },
  fr: {
    // Auth & API messages
    registered: 'Inscription réussie',
    emailAlreadyExists: 'Cette adresse e-mail est déjà utilisée.',
    usernameAlreadyExists: 'Ce nom d’utilisateur est déjà utilisé.',
    login: 'Connexion réussie',
    invalidCredentials: 'Identifiants invalides',
    otpSent: 'Code de vérification envoyé',
    otpEmailSubject: 'Code de vérification Work Visa Connect',
    otpEmailBody: 'Votre code de vérification est {code}',
    otpRateLimit: 'Veuillez attendre {seconds} secondes avant de demander un autre code.',
    otpDisabled: 'La vérification OTP est désactivée',
    passwordResetRequestAccepted: 'Si un compte correspond à cette adresse, un lien de réinitialisation sera envoyé sous peu.',
    passwordResetEmailSubject: 'Réinitialisez votre mot de passe Work Visa Connect',
    passwordResetEmailBody: 'Utilisez ce lien pour réinitialiser votre mot de passe dans les 15 minutes : {url}',
    passwordResetUnavailable: 'L’e-mail de récupération est temporairement indisponible. Réessayez plus tard.',
    passwordResetSuccess: 'Votre mot de passe a été mis à jour avec succès.',

    // Legacy payment report keys
    paymentReportSubject: 'Confirmation de paiement Work Visa Connect',
    paymentReportTitle: 'Paiement confirmé',
    paymentReportIntro: 'Nous avons reçu le paiement de votre demande de visa de travail.',
    paymentReportApplication: 'Numéro de demande',
    paymentReportDestination: 'Destination',
    paymentReportProgram: 'Programme',
    paymentReportAmount: 'Montant payé',
    paymentReportDate: 'Date du paiement',
    paymentReportNextSteps: 'Votre demande est en attente d’examen. Connectez-vous à votre compte Work Visa Connect pour suivre son état et les prochaines étapes demandées.',
    paymentReportDisclaimer: 'Cette confirmation ne constitue pas une décision d’immigration ni une garantie d’admissibilité.',
    paymentReportMissingData: 'Les détails de votre demande ne sont pas disponibles.',

    // Common email chrome
    emailSentTo: 'Cet e-mail a été envoyé à {{recipient}}.',
    emailTroubleWithButton: 'Si le bouton ne fonctionne pas, copiez et collez ce lien dans votre navigateur :',
    emailOpenPortal: 'Ouvrir le portail candidat',
    emailSignIn: 'Se connecter à votre compte',
    emailNotAvailable: 'Indisponible',
    emailFooterDisclaimer: 'Notification automatique de {{projectName}}. Veuillez ne pas répondre directement à ce message.',
    emailLabelApplication: 'Numéro de dossier',
    emailLabelDestination: 'Destination',
    emailLabelProgram: 'Programme',
    emailLabelAmount: 'Montant',
    emailLabelRefundedAmount: 'Montant remboursé',
    emailLabelDate: 'Date',
    emailLabelDeadline: 'Date limite de paiement',
    emailLabelStatus: 'Nouveau statut',
    emailLabelNotes: 'Notes',
    emailLabelRequirement: 'Exigence',
    emailLabelDetails: 'Détails',
    emailLabelMessage: 'Message',

    // Application status labels
    statusInReview: 'En cours d’examen',
    statusNeedsAttention: 'Attention requise',
    statusApproved: 'Approuvée',
    statusRejected: 'Non approuvée',
    statusPendingPayment: 'Paiement en attente',
    statusPending: 'En attente d’examen',
    statusCancelled: 'Annulée',

    // OTP email
    emailOtpBadge: 'Vérification',
    emailOtpSubject: '{{projectName}} — Code de vérification',
    emailOtpTitle: 'Vérifiez votre adresse e-mail',
    emailOtpBody: 'Utilisez le code de vérification ci-dessous pour confirmer votre adresse e-mail et activer votre compte.',
    emailOtpExpiry: 'Ce code expire dans {{minutes}} minutes.',
    emailOtpIgnore: 'Si vous n’avez pas demandé ce code, vous pouvez ignorer cet e-mail.',

    // Password reset email
    emailPasswordResetBadge: 'Sécurité',
    emailPasswordResetSubject: '{{projectName}} — Réinitialisez votre mot de passe',
    emailPasswordResetTitle: 'Réinitialisez votre mot de passe',
    emailPasswordResetBody: 'Nous avons reçu une demande de réinitialisation du mot de passe de votre compte. Cliquez sur le bouton ci-dessous pour choisir un nouveau mot de passe.',
    emailPasswordResetCta: 'Réinitialiser le mot de passe',
    emailPasswordResetExpiry: 'Ce lien expire dans {{minutes}} minutes et ne peut être utilisé qu’une seule fois.',
    emailPasswordResetIgnore: 'Si vous n’avez pas demandé cette réinitialisation, vous pouvez ignorer cet e-mail.',

    // Password changed email
    emailPasswordChangedBadge: 'Sécurité',
    emailPasswordChangedSubject: '{{projectName}} — Votre mot de passe a été mis à jour',
    emailPasswordChangedTitle: 'Mot de passe mis à jour',
    emailPasswordChangedBody: 'Le mot de passe de votre compte a récemment été modifié. Par sécurité, vos sessions actives ont été déconnectées.',
    emailPasswordChangedWarning: 'Si vous n’êtes pas à l’origine de ce changement, réinitialisez immédiatement votre mot de passe ou contactez l’assistance.',

    // Welcome email
    emailWelcomeBadge: 'Bienvenue',
    emailWelcomeSubject: 'Bienvenue sur {{projectName}}',
    emailWelcomeTitle: 'Bienvenue, {{username}}',
    emailWelcomeBody: 'Votre compte {{projectName}} est prêt. Vous pouvez évaluer votre profil, déposer une demande de visa de travail, téléverser vos documents et suivre votre dossier depuis le portail.',
    emailWelcomeCta: 'Accéder à votre portail',

    // Payment confirmed email
    emailPaymentConfirmedBadge: 'Paiement',
    emailPaymentConfirmedSubject: '{{projectName}} — Confirmation de paiement ({{applicationNumber}})',
    emailPaymentConfirmedTitle: 'Paiement confirmé',
    emailPaymentConfirmedBody: 'Nous avons reçu le paiement de votre demande de visa de travail. Votre dossier est désormais en attente d’examen.',
    emailPaymentConfirmedNextSteps: 'Connectez-vous à votre portail pour suivre l’avancement, les messages et les prochaines étapes.',
    emailPaymentConfirmedDisclaimer: 'Cette confirmation ne constitue pas une décision d’immigration ni une garantie d’admissibilité.',

    // Payment refunded email
    emailPaymentRefundedBadge: 'Remboursement',
    emailPaymentRefundedSubject: '{{projectName}} — Paiement remboursé ({{applicationNumber}})',
    emailPaymentRefundedTitle: 'Remboursement effectué',
    emailPaymentRefundedBody: 'Un remboursement a été traité pour votre demande de visa de travail. Selon votre banque, son apparition peut prendre plusieurs jours ouvrés.',

    // Application submitted email
    emailAppSubmittedBadge: 'Demande',
    emailAppSubmittedSubject: '{{projectName}} — Demande reçue ({{applicationNumber}})',
    emailAppSubmittedTitle: 'Demande reçue',
    emailAppSubmittedBody: 'Votre demande de visa de travail a été soumise et attend le paiement pour entrer en cours d’examen.',
    emailAppSubmittedNextSteps: 'Finalisez le paiement avant la date limite ci-dessous afin de maintenir votre dossier actif.',
    emailAppSubmittedCta: 'Finaliser le paiement',

    // Application expired email
    emailAppExpiredBadge: 'Demande',
    emailAppExpiredSubject: '{{projectName}} — Délai de paiement expiré ({{applicationNumber}})',
    emailAppExpiredTitle: 'Délai de paiement expiré',
    emailAppExpiredBody: 'La date limite de paiement de votre demande de visa de travail est dépassée ; votre dossier a donc été annulé.',
    emailAppExpiredNextSteps: 'Vous pouvez démarrer une nouvelle demande à tout moment depuis votre portail.',

    // Application status changed email
    emailStatusChangedBadge: 'Mise à jour',
    emailStatusChangedSubject: '{{projectName}} — Statut mis à jour ({{applicationNumber}})',
    emailStatusChangedTitle: 'Le statut de votre dossier a changé',
    emailStatusChangedBody: 'Une mise à jour concerne votre demande de visa de travail {{applicationNumber}}. Consultez le nouveau statut ci-dessous et connectez-vous pour plus de détails.',
    emailStatusChangedNeedsAttention: 'Notre équipe a besoin d’informations supplémentaires ou d’une action de votre part. Consultez votre portail dès que possible.',
    emailStatusChangedApproved: 'Félicitations ! Votre dossier est marqué comme approuvé dans le portail. Connectez-vous pour consulter les prochaines instructions.',
    emailStatusChangedRejected: 'Votre dossier n’a pas pu être approuvé à ce stade. Connectez-vous au portail pour consulter les messages de notre équipe.',

    // New message email
    emailNewMessageBadge: 'Message',
    emailNewMessageSubject: '{{projectName}} — Nouveau message sur le dossier {{applicationNumber}}',
    emailNewMessageTitle: 'Vous avez un nouveau message',
    emailNewMessageBody: 'Notre équipe a envoyé un nouveau message concernant votre demande de visa de travail {{applicationNumber}}.',
    emailNewMessageCta: 'Voir le message dans le portail',

    // Appointment email
    emailAppointmentBadge: 'Rendez-vous',
    emailAppointmentSubjectScheduled: '{{projectName}} — Rendez-vous programmé ({{applicationNumber}})',
    emailAppointmentSubjectRescheduled: '{{projectName}} — Rendez-vous reprogrammé ({{applicationNumber}})',
    emailAppointmentTitleScheduled: 'Rendez-vous programmé',
    emailAppointmentTitleRescheduled: 'Rendez-vous reprogrammé',
    emailAppointmentBodyScheduled: 'Un rendez-vous a été programmé pour votre demande de visa de travail {{applicationNumber}}.',
    emailAppointmentBodyRescheduled: 'Le rendez-vous pour votre demande de visa de travail {{applicationNumber}} a été déplacé à une nouvelle date.',

    // Requirement added email
    emailRequirementBadge: 'Action requise',
    emailRequirementSubject: '{{projectName}} — Nouvelle exigence ({{applicationNumber}})',
    emailRequirementTitle: 'Nouvelle exigence demandée',
    emailRequirementBody: 'Notre équipe a ajouté une nouvelle exigence à votre demande de visa de travail {{applicationNumber}}. Connectez-vous au portail pour en consulter les détails.',

    // Account access changed email
    emailAccessBadge: 'Compte',
    emailAccessBlockedSubject: '{{projectName}} — Accès au compte suspendu',
    emailAccessBlockedTitle: 'Votre compte a été suspendu',
    emailAccessBlockedBody: 'L’accès à votre compte {{projectName}} a été suspendu par un administrateur. Si vous pensez qu’il s’agit d’une erreur, contactez l’assistance.',
    emailAccessUnblockedSubject: '{{projectName}} — Accès au compte rétabli',
    emailAccessUnblockedTitle: 'L’accès à votre compte est rétabli',
    emailAccessUnblockedBody: 'L’accès à votre compte {{projectName}} a été rétabli. Vous pouvez vous reconnecter pour gérer vos demandes.'
  },
  pt: {
    // Auth & API messages
    registered: 'Cadastro realizado com sucesso',
    emailAlreadyExists: 'Este endereço de e-mail já está em uso.',
    usernameAlreadyExists: 'Este nome de usuário já está em uso.',
    login: 'Login realizado com sucesso',
    invalidCredentials: 'Credenciais inválidas',
    otpSent: 'Código de verificação enviado',
    otpEmailSubject: 'Código de verificação da Work Visa Connect',
    otpEmailBody: 'Seu código de verificação é {code}',
    otpRateLimit: 'Aguarde {seconds} segundos antes de solicitar outro código.',
    otpDisabled: 'A verificação OTP está desativada',
    passwordResetRequestAccepted: 'Se houver uma conta com este e-mail, um link para redefinir a senha será enviado em breve.',
    passwordResetEmailSubject: 'Redefina sua senha da Work Visa Connect',
    passwordResetEmailBody: 'Use este link para redefinir sua senha nos próximos 15 minutos: {url}',
    passwordResetUnavailable: 'O e-mail de recuperação está temporariamente indisponível. Tente novamente mais tarde.',
    passwordResetSuccess: 'Sua senha foi atualizada com sucesso.',

    // Legacy payment report keys
    paymentReportSubject: 'Confirmação de pagamento da Work Visa Connect',
    paymentReportTitle: 'Pagamento confirmado',
    paymentReportIntro: 'Recebemos o pagamento da sua solicitação de visto de trabalho.',
    paymentReportApplication: 'Número da solicitação',
    paymentReportDestination: 'Destino',
    paymentReportProgram: 'Programa',
    paymentReportAmount: 'Valor pago',
    paymentReportDate: 'Data do pagamento',
    paymentReportNextSteps: 'Sua solicitação está aguardando análise. Entre na sua conta Work Visa Connect para acompanhar o status e as próximas etapas solicitadas.',
    paymentReportDisclaimer: 'Esta confirmação não é uma decisão de imigração nem uma garantia de elegibilidade.',
    paymentReportMissingData: 'Os detalhes da sua solicitação não estão disponíveis.',

    // Common email chrome
    emailSentTo: 'Este e-mail foi enviado para {{recipient}}.',
    emailTroubleWithButton: 'Se o botão não funcionar, copie e cole este link no seu navegador:',
    emailOpenPortal: 'Abrir portal do candidato',
    emailSignIn: 'Entrar na sua conta',
    emailNotAvailable: 'Indisponível',
    emailFooterDisclaimer: 'Notificação automática da {{projectName}}. Por favor, não responda diretamente a esta mensagem.',
    emailLabelApplication: 'Número do processo',
    emailLabelDestination: 'Destino',
    emailLabelProgram: 'Programa',
    emailLabelAmount: 'Valor',
    emailLabelRefundedAmount: 'Valor reembolsado',
    emailLabelDate: 'Data',
    emailLabelDeadline: 'Prazo de pagamento',
    emailLabelStatus: 'Novo status',
    emailLabelNotes: 'Observações',
    emailLabelRequirement: 'Requisito',
    emailLabelDetails: 'Detalhes',
    emailLabelMessage: 'Mensagem',

    // Application status labels
    statusInReview: 'Em análise',
    statusNeedsAttention: 'Precisa de atenção',
    statusApproved: 'Aprovada',
    statusRejected: 'Não aprovada',
    statusPendingPayment: 'Pagamento pendente',
    statusPending: 'Aguardando análise',
    statusCancelled: 'Cancelada',

    // OTP email
    emailOtpBadge: 'Verificação',
    emailOtpSubject: '{{projectName}} — Código de verificação',
    emailOtpTitle: 'Verifique seu endereço de e-mail',
    emailOtpBody: 'Use o código de verificação abaixo para confirmar seu e-mail e ativar sua conta.',
    emailOtpExpiry: 'Este código expira em {{minutes}} minutos.',
    emailOtpIgnore: 'Se você não solicitou este código, pode ignorar este e-mail.',

    // Password reset email
    emailPasswordResetBadge: 'Segurança',
    emailPasswordResetSubject: '{{projectName}} — Redefina sua senha',
    emailPasswordResetTitle: 'Redefina sua senha',
    emailPasswordResetBody: 'Recebemos uma solicitação para redefinir a senha da sua conta. Clique no botão abaixo para escolher uma nova senha.',
    emailPasswordResetCta: 'Redefinir senha',
    emailPasswordResetExpiry: 'Este link expira em {{minutes}} minutos e só pode ser usado uma vez.',
    emailPasswordResetIgnore: 'Se você não solicitou a redefinição de senha, pode ignorar este e-mail.',

    // Password changed email
    emailPasswordChangedBadge: 'Segurança',
    emailPasswordChangedSubject: '{{projectName}} — Sua senha foi atualizada',
    emailPasswordChangedTitle: 'Senha atualizada com sucesso',
    emailPasswordChangedBody: 'A senha da sua conta foi alterada recentemente. Por segurança, suas sessões ativas foram encerradas.',
    emailPasswordChangedWarning: 'Se você não fez essa alteração, redefina sua senha imediatamente ou entre em contato com o suporte.',

    // Welcome email
    emailWelcomeBadge: 'Boas-vindas',
    emailWelcomeSubject: 'Boas-vindas à {{projectName}}',
    emailWelcomeTitle: 'Boas-vindas, {{username}}',
    emailWelcomeBody: 'Sua conta na {{projectName}} está pronta. Você pode avaliar seu perfil, enviar uma solicitação de visto de trabalho, anexar documentos e acompanhar seu processo pelo portal.',
    emailWelcomeCta: 'Ir para o portal',

    // Payment confirmed email
    emailPaymentConfirmedBadge: 'Pagamento',
    emailPaymentConfirmedSubject: '{{projectName}} — Confirmação de pagamento ({{applicationNumber}})',
    emailPaymentConfirmedTitle: 'Pagamento confirmado',
    emailPaymentConfirmedBody: 'Recebemos o pagamento da sua solicitação de visto de trabalho. Seu processo está agora aguardando análise.',
    emailPaymentConfirmedNextSteps: 'Entre no seu portal para acompanhar atualizações de status, mensagens e próximas etapas.',
    emailPaymentConfirmedDisclaimer: 'Esta confirmação não é uma decisão de imigração nem uma garantia de elegibilidade.',

    // Payment refunded email
    emailPaymentRefundedBadge: 'Reembolso',
    emailPaymentRefundedSubject: '{{projectName}} — Pagamento reembolsado ({{applicationNumber}})',
    emailPaymentRefundedTitle: 'Reembolso processado',
    emailPaymentRefundedBody: 'Um reembolso foi processado para sua solicitação de visto de trabalho. Dependendo do seu banco, pode levar alguns dias úteis para aparecer.',

    // Application submitted email
    emailAppSubmittedBadge: 'Solicitação',
    emailAppSubmittedSubject: '{{projectName}} — Solicitação recebida ({{applicationNumber}})',
    emailAppSubmittedTitle: 'Solicitação recebida',
    emailAppSubmittedBody: 'Sua solicitação de visto de trabalho foi enviada e está aguardando pagamento para entrar em análise.',
    emailAppSubmittedNextSteps: 'Conclua o pagamento antes do prazo abaixo para manter sua solicitação ativa.',
    emailAppSubmittedCta: 'Concluir pagamento',

    // Application expired email
    emailAppExpiredBadge: 'Solicitação',
    emailAppExpiredSubject: '{{projectName}} — Prazo de pagamento expirado ({{applicationNumber}})',
    emailAppExpiredTitle: 'O prazo de pagamento expirou',
    emailAppExpiredBody: 'O prazo de pagamento da sua solicitação de visto de trabalho expirou, portanto esta solicitação foi cancelada.',
    emailAppExpiredNextSteps: 'Você pode iniciar uma nova solicitação a qualquer momento pelo portal.',

    // Application status changed email
    emailStatusChangedBadge: 'Atualização',
    emailStatusChangedSubject: '{{projectName}} — Status atualizado ({{applicationNumber}})',
    emailStatusChangedTitle: 'O status do seu processo foi atualizado',
    emailStatusChangedBody: 'Há uma atualização na sua solicitação de visto de trabalho {{applicationNumber}}. Confira o novo status abaixo e entre no portal para mais detalhes.',
    emailStatusChangedNeedsAttention: 'Nossa equipe precisa de informações adicionais ou de uma ação sua. Verifique seu portal o quanto antes.',
    emailStatusChangedApproved: 'Parabéns! Seu processo foi marcado como aprovado no portal. Entre para conferir as próximas instruções.',
    emailStatusChangedRejected: 'Seu processo não pôde ser aprovado nesta etapa. Entre no seu portal para ler as mensagens e orientações da equipe.',

    // New message email
    emailNewMessageBadge: 'Mensagem',
    emailNewMessageSubject: '{{projectName}} — Nova mensagem no processo {{applicationNumber}}',
    emailNewMessageTitle: 'Você tem uma nova mensagem',
    emailNewMessageBody: 'Nossa equipe enviou uma nova mensagem sobre sua solicitação de visto de trabalho {{applicationNumber}}.',
    emailNewMessageCta: 'Ver mensagem no portal',

    // Appointment email
    emailAppointmentBadge: 'Agendamento',
    emailAppointmentSubjectScheduled: '{{projectName}} — Agendamento confirmado ({{applicationNumber}})',
    emailAppointmentSubjectRescheduled: '{{projectName}} — Agendamento alterado ({{applicationNumber}})',
    emailAppointmentTitleScheduled: 'Agendamento confirmado',
    emailAppointmentTitleRescheduled: 'Agendamento alterado',
    emailAppointmentBodyScheduled: 'Um agendamento foi marcado para sua solicitação de visto de trabalho {{applicationNumber}}.',
    emailAppointmentBodyRescheduled: 'O agendamento da sua solicitação de visto de trabalho {{applicationNumber}} foi atualizado para uma nova data e horário.',

    // Requirement added email
    emailRequirementBadge: 'Ação necessária',
    emailRequirementSubject: '{{projectName}} — Novo requisito ({{applicationNumber}})',
    emailRequirementTitle: 'Novo requisito solicitado',
    emailRequirementBody: 'Nossa equipe adicionou um novo requisito à sua solicitação de visto de trabalho {{applicationNumber}}. Entre no portal para conferir os detalhes.',

    // Account access changed email
    emailAccessBadge: 'Conta',
    emailAccessBlockedSubject: '{{projectName}} — Acesso à conta suspenso',
    emailAccessBlockedTitle: 'Sua conta foi suspensa',
    emailAccessBlockedBody: 'O acesso à sua conta na {{projectName}} foi suspenso por um administrador. Se acreditar que houve um engano, entre em contato com o suporte.',
    emailAccessUnblockedSubject: '{{projectName}} — Acesso à conta restaurado',
    emailAccessUnblockedTitle: 'O acesso à sua conta foi restaurado',
    emailAccessUnblockedBody: 'O acesso à sua conta na {{projectName}} foi restaurado. Você já pode entrar novamente para gerenciar suas solicitações.'
  }
};

export function isSupportedLanguage(locale: unknown): locale is SupportedLanguage {
  return typeof locale === 'string' && SUPPORTED_LOCALES.includes(locale as SupportedLanguage);
}

/**
 * Normalizes any locale string (e.g. 'es-MX', 'es_ES', 'EN-us', 'fr-CA', 'pt-BR')
 * to one of the supported languages, defaulting to English ('en').
 */
export function normalizeLocale(value: unknown): SupportedLanguage {
  if (typeof value !== 'string') return DEFAULT_LOCALE;
  const raw = value.trim().replace(/-/g, '_');
  if (!raw) return DEFAULT_LOCALE;
  const code = raw.toLowerCase().split(/[_.,;]/, 1)[0];
  return isSupportedLanguage(code) ? code : DEFAULT_LOCALE;
}

/**
 * Resolves the first non-empty supported locale from candidates, defaulting to English ('en').
 * Mirrors Circles' resolveLocale(...candidates).
 */
export function resolveLocale(...candidates: unknown[]): SupportedLanguage {
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return normalizeLocale(candidate.split(',')[0].split(';')[0].trim());
    }
  }
  return DEFAULT_LOCALE;
}

/**
 * Reads locale from the X-Language request header (matching Circles),
 * with optional fallback to Accept-Language when X-Language is absent.
 */
export function localeFromRequest(req: {
  header?: (name: string) => string | undefined;
  get?: (name: string) => string | undefined;
  headers?: Record<string, string | string[] | undefined>;
}): SupportedLanguage {
  const xLanguage = req.header?.('X-Language')
    ?? req.get?.('X-Language')
    ?? (typeof req.headers?.['x-language'] === 'string' ? req.headers['x-language'] : undefined);
  return resolveLocale(xLanguage);
}

export function getCatalog(locale: unknown): Record<string, string> {
  const normalized = normalizeLocale(locale);
  return messages[normalized];
}

/**
 * Interpolates {{key}} (Circles style) and {key} (legacy style) placeholders.
 */
export function interpolate(template: string, params: Record<string, unknown> = {}): string {
  return String(template)
    .replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (_match, key: string) => {
      const value = params[key];
      return value === undefined || value === null ? '' : String(value);
    })
    .replace(/\{([A-Za-z0-9_.-]+)\}/g, (_match, key: string) => {
      if (!(key in params)) return _match;
      const value = params[key];
      return value === undefined || value === null ? '' : String(value);
    });
}

export function translate(
  key: string,
  params: Record<string, unknown> = {},
  locale: unknown = DEFAULT_LOCALE
): string {
  const normalized = normalizeLocale(locale);
  const resolved = messages[normalized][key] ?? messages[DEFAULT_LOCALE][key];
  if (typeof resolved !== 'string') {
    return key;
  }
  return interpolate(resolved, params);
}

export function t(locale: string | undefined, key: string, params?: Record<string, unknown>): string {
  const normalized = normalizeLocale(locale);
  const resolved = messages[normalized][key] ?? messages[DEFAULT_LOCALE][key] ?? key;
  return params ? interpolate(resolved, params) : resolved;
}

export function intlLocaleFor(locale: unknown): string {
  const normalized = normalizeLocale(locale);
  return ({ en: 'en-US', es: 'es-ES', fr: 'fr-FR', pt: 'pt-PT' } as const)[normalized];
}
