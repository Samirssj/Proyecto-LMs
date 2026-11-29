package com.openlms.application.service;

import com.openlms.domain.model.SocialProfile;
import com.openlms.infrastructure.persistence.PerfilDAO;
import org.springframework.stereotype.Service;

import java.sql.SQLException;
import java.util.Optional;
import java.util.UUID;

/**
 * Servicio de Gestión de Perfil Público y Validación de URLs Sociales (RF03).
 */
@Service
public class ProfileService {

    private final PerfilDAO perfilDAO;

    public ProfileService(PerfilDAO perfilDAO) {
        this.perfilDAO = perfilDAO;
    }

    public Optional<SocialProfile> obtenerPerfil(UUID userId) throws SQLException {
        return perfilDAO.obtenerPorUsuario(userId);
    }

    public void actualizarPerfil(SocialProfile profile) throws SQLException {
        if (!profile.validateUrls()) {
            throw new IllegalArgumentException("RF03 CA2: Una o más URLs tienen formato inválido.");
        }
        perfilDAO.guardarPerfil(profile);
    }
}

