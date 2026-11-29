package com.openlms.application.service;

import com.openlms.domain.model.User;
import com.openlms.infrastructure.persistence.AuditoriaDAO;
import com.openlms.infrastructure.persistence.UsuarioDAO;
import org.springframework.stereotype.Service;

import java.sql.SQLException;
import java.util.Optional;
import java.util.UUID;

/**
 * Servicio de Autenticación y Auditoría de Accesos (CU-01, RF01, RF13).
 */
@Service
public class AuthService {

    private final UsuarioDAO usuarioDAO;
    private final AuditoriaDAO auditoriaDAO;

    public AuthService(UsuarioDAO usuarioDAO, AuditoriaDAO auditoriaDAO) {
        this.usuarioDAO = usuarioDAO;
        this.auditoriaDAO = auditoriaDAO;
    }

    public Optional<User> autenticarUsuario(String email, String ipAddress) throws SQLException {
        Optional<User> userOpt = usuarioDAO.buscarPorEmail(email);
        if (userOpt.isEmpty()) {
            auditoriaDAO.registrarAccesoDenegado(
                    null,
                    ipAddress,
                    "/api/v1/auth/login",
                    "POST",
                    401,
                    "401 Unauthorized: Intento de inicio de sesión con correo no registrado (" + email + ")"
            );
        }
        return userOpt;
    }

    public Optional<User> buscarPorId(UUID userId) throws SQLException {
        return usuarioDAO.buscarPorId(userId);
    }
}

