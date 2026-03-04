import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { supabase } from '../config/supabase';
import { config } from '../config/environment';

const generateAccessToken = (user: any) => {
    return jwt.sign(
        { id: user.id, email: user.email },
        config.auth.jwtSecret as jwt.Secret,
        { expiresIn: config.auth.jwtExpiresIn as any }
    );
};

const generateRefreshToken = (user: any) => {
    return jwt.sign(
        { id: user.id },
        config.auth.refreshTokenSecret as jwt.Secret,
        { expiresIn: config.auth.refreshTokenExpiresIn as any }
    );
};

export const register = async (req: Request, res: Response) => {
    const { email, password, full_name } = req.body;

    try {
        // 1. Create user in Supabase Auth
        // The database trigger 'handle_new_user' will automatically create
        // the public.profiles entry and assign the 'customer' role.
        const { data: authData, error: authError } = await supabase.auth.signUp({
            email,
            password,
            options: {
                data: {
                    full_name
                }
            }
        });

        if (authError) throw authError;
        if (!authData.user) throw new Error('User creation failed');

        res.status(201).json({
            user: { id: authData.user.id, email, full_name },
            message: 'User registered successfully.'
        });
    } catch (error: any) {
        let errorMessage = error.message;

        // Supabase returns standard messages, map to something user friendly if needed
        if (errorMessage.includes('Database error saving new user')) {
            errorMessage = 'An internal database error occurred while creating your profile. Please try again later.';
        }

        res.status(400).json({
            error: {
                code: 'REGISTRATION_FAILED',
                message: errorMessage
            }
        });
    }
};

export const login = async (req: Request, res: Response) => {
    const { email, password } = req.body;

    try {
        // 1. Authenticate with Supabase Auth
        const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
            email,
            password,
        });

        if (authError) throw authError;

        // 2. Get user roles
        const { data: userRoles } = await supabase
            .from('user_roles')
            .select('roles(name)')
            .eq('user_id', authData.user.id);

        const roles = userRoles?.map((ur: any) => ur.roles.name) || [];

        // 3. Generate tokens
        const user = { id: authData.user.id, email: authData.user.email };
        const accessToken = generateAccessToken(user);
        const refreshToken = generateRefreshToken(user);

        // 4. Store refresh token hash in DB
        const tokenHash = await bcrypt.hash(refreshToken, 10);
        await supabase
            .from('refresh_tokens')
            .insert([{
                user_id: authData.user.id,
                token_hash: tokenHash,
                expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
            }]);

        // 5. Set refresh token in HttpOnly cookie
        res.cookie('refresh_token', refreshToken, {
            httpOnly: true,
            secure: config.isProduction,
            sameSite: 'strict',
            maxAge: 7 * 24 * 60 * 60 * 1000
        });

        res.status(200).json({
            user: { id: authData.user.id, email: authData.user.email, roles },
            access_token: accessToken
        });
    } catch (error: any) {
        res.status(401).json({
            error: {
                code: 'LOGIN_FAILED',
                message: 'Invalid email or password'
            }
        });
    }
};

export const logout = async (req: Request, res: Response) => {
    const refreshToken = req.cookies?.refresh_token;

    if (refreshToken) {
        // Find and revoke token in DB
        // (In a real app, we'd hash the provided token and compare)
        // For simplicity here, we'll clear the cookie and sign out of Supabase
        res.clearCookie('refresh_token');
    }

    await supabase.auth.signOut();
    res.status(204).send();
};

export const refresh = async (req: Request, res: Response) => {
    const refreshToken = req.cookies?.refresh_token;

    if (!refreshToken) {
        return res.status(401).json({ error: { message: 'Refresh token missing' } });
    }

    try {
        const decoded = jwt.verify(refreshToken, config.auth.refreshTokenSecret) as any;

        // Find user
        const { data: userData, error } = await supabase
            .from('profiles')
            .select('id, email')
            .eq('id', decoded.id)
            .single();

        if (error || !userData) throw new Error('User not found');

        const accessToken = generateAccessToken(userData);

        res.status(200).json({ access_token: accessToken });
    } catch (error) {
        res.status(401).json({ error: { message: 'Invalid refresh token' } });
    }
};

export const me = async (req: any, res: Response) => {
    if (!req.user) {
        return res.status(401).json({ error: { message: 'Unauthorized' } });
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', req.user.id)
        .single();

    res.status(200).json({
        ...profile,
        roles: req.user.roles
    });
};
