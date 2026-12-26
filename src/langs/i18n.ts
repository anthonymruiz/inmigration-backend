const messages: Record<string, Record<string, string>> = {
  en: {
    registered: 'User registered successfully',
    emailAlreadyExists: 'This email address is already in use.',
    usernameAlreadyExists: 'This username is already in use.',
    login: 'Login successful',
    invalidCredentials: 'Invalid credentials',
    otpSent: 'Verification code sent',
    otpEmailSubject: 'Inmigration verification code',
    otpEmailBody: 'Your verification code is {code}',
    otpRateLimit: 'Wait {seconds} seconds before requesting another code.',
    otpDisabled: 'OTP verification is disabled',
    passwordResetRequestAccepted: 'If an account matches that email, a reset link will be sent shortly.',
    passwordResetEmailSubject: 'Reset your Inmigration password',
    passwordResetEmailBody: 'Use this link to reset your password within 15 minutes: {url}',
    passwordResetUnavailable: 'Password recovery email is temporarily unavailable. Please try again later.'
  },
  es: {
    registered: 'Usuario registrado exitosamente',
    emailAlreadyExists: 'Este correo electrónico ya está registrado.',
    usernameAlreadyExists: 'Este nombre de usuario ya está en uso.',
    login: 'Inicio de sesión exitoso',
    invalidCredentials: 'Credenciales inválidas',
    otpSent: 'Código de verificación enviado',
    otpEmailSubject: 'Código de verificación de Inmigration',
    otpEmailBody: 'Tu código de verificación es {code}',
    otpRateLimit: 'Espera {seconds} segundos antes de solicitar otro código.',
    otpDisabled: 'La verificación OTP está desactivada',
    passwordResetRequestAccepted: 'Si existe una cuenta con ese correo, recibirás un enlace para restablecer la contraseña.',
    passwordResetEmailSubject: 'Restablece tu contraseña de Inmigration',
    passwordResetEmailBody: 'Usa este enlace para restablecer tu contraseña en los próximos 15 minutos: {url}',
    passwordResetUnavailable: 'El correo de recuperación no está disponible temporalmente. Inténtalo más tarde.'
  },
  fr: {
    registered: 'Inscription réussie',
    emailAlreadyExists: 'Cette adresse e-mail est déjà utilisée.',
    usernameAlreadyExists: 'Ce nom d’utilisateur est déjà utilisé.',
    login: 'Connexion réussie',
    invalidCredentials: 'Identifiants invalides',
    otpSent: 'Code de vérification envoyé',
    otpEmailSubject: 'Code de vérification Inmigration',
    otpEmailBody: 'Votre code de vérification est {code}',
    otpRateLimit: 'Veuillez attendre {seconds} secondes avant de demander un autre code.',
    otpDisabled: 'La vérification OTP est désactivée',
    passwordResetRequestAccepted: 'Si un compte correspond à cette adresse, un lien de réinitialisation sera envoyé sous peu.',
    passwordResetEmailSubject: 'Réinitialisez votre mot de passe Inmigration',
    passwordResetEmailBody: 'Utilisez ce lien pour réinitialiser votre mot de passe dans les 15 minutes : {url}',
    passwordResetUnavailable: 'L’e-mail de récupération est temporairement indisponible. Réessayez plus tard.'
  },
  pt: {
    registered: 'Cadastro realizado com sucesso',
    emailAlreadyExists: 'Este endereço de e-mail já está em uso.',
    usernameAlreadyExists: 'Este nome de usuário já está em uso.',
    login: 'Login realizado com sucesso',
    invalidCredentials: 'Credenciais inválidas',
    otpSent: 'Código de verificação enviado',
    otpEmailSubject: 'Código de verificação da Inmigration',
    otpEmailBody: 'Seu código de verificação é {code}',
    otpRateLimit: 'Aguarde {seconds} segundos antes de solicitar outro código.',
    otpDisabled: 'A verificação OTP está desativada',
    passwordResetRequestAccepted: 'Se houver uma conta com este e-mail, um link para redefinir a senha será enviado em breve.',
    passwordResetEmailSubject: 'Redefina sua senha da Inmigration',
    passwordResetEmailBody: 'Use este link para redefinir sua senha nos próximos 15 minutos: {url}',
    passwordResetUnavailable: 'O e-mail de recuperação está temporariamente indisponível. Tente novamente mais tarde.'
  }
};

export type SupportedLanguage = 'en' | 'es' | 'fr' | 'pt';

export function isSupportedLanguage(locale: unknown): locale is SupportedLanguage {
  return typeof locale === 'string' && ['en', 'es', 'fr', 'pt'].includes(locale);
}

export function t(locale: string | undefined, key: string): string {
  const language = locale?.toLowerCase().split(/[-,;]/, 1)[0];
  return messages[language && messages[language] ? language : 'en'][key] || messages.en[key] || key;
}
