import bcrypt from 'bcryptjs';
import jwt, { SignOptions } from 'jsonwebtoken';
import { AppDataSource } from '../config/database.js';
import { ENV } from '../config/env.js';
import type { SupportedLanguage } from '../langs/i18n.js';
import { User } from '../models/user.entity.js';
import { validatePassword } from './password-validation.js';

const EMAIL_PATTERN = /^(?!.*\.\.)[A-Za-z0-9_%+-]+(?:\.[A-Za-z0-9_%+-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;

export class AuthService {
  private get repository() {
    return AppDataSource.getRepository(User);
  }

  async register(email: string, username: string, password: string, languagePreference: SupportedLanguage = 'en') {
    if (typeof email !== 'string' || email.length > 254 || !EMAIL_PATTERN.test(email)) {
      throw new Error('A valid email address is required');
    }
    if (typeof username !== 'string' || !/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
      throw new Error('Username must be 3 to 30 letters, numbers, or underscores');
    }
    validatePassword(password);
    const normalizedEmail = email.toLowerCase();
    if (await this.repository.exist({ where: { email: normalizedEmail } })) throw new Error('EMAIL_ALREADY_EXISTS');
    if (await this.repository.exist({ where: { username } })) throw new Error('USERNAME_ALREADY_EXISTS');
    const user = this.repository.create({
      email: normalizedEmail,
      username,
      password: await bcrypt.hash(password, 10),
      languagePreference,
      emailVerified: !ENV.otpEnabled
    });
    return this.repository.save(user);
  }

  async login(login: string, password: string) {
    if (typeof login !== 'string' || typeof password !== 'string') throw new Error('Invalid credentials');
    const user = await this.repository.findOne({
      where: [{ email: login.toLowerCase() }, { username: login }]
    });
    if (!user || !(await bcrypt.compare(password, user.password))) throw new Error('invalidCredentials');
    if (user.accessBlocked) throw new Error('invalidCredentials');
    if (ENV.otpEnabled && !user.emailVerified) throw new Error('Email is not verified');
    return user;
  }

  generateToken(user: User) {
    const options: SignOptions = { expiresIn: ENV.jwtExpiresIn as SignOptions['expiresIn'] };
    return jwt.sign({
      sub: user.id,
      role: user.role,
      language: user.languagePreference,
      version: user.tokenVersion
    }, ENV.jwtSecret, options);
  }

  getPublicUser(user: User) {
    const { password, ...publicUser } = user;
    return publicUser;
  }
}
