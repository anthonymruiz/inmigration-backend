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
    otpDisabled: 'OTP verification is disabled'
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
    otpDisabled: 'La verificación OTP está desactivada'
  }
};

export function t(locale: string | undefined, key: string): string {
  return messages[locale && messages[locale] ? locale : 'en'][key] || key;
}
