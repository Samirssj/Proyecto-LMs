package com.openlms.application.service;

import com.openlms.infrastructure.persistence.UsuarioDAO;
import org.springframework.stereotype.Service;

import java.sql.SQLException;
import java.util.List;
import java.util.UUID;

/**
 * Servicio para el Rol Dual Dinámico Estudiante <-> Docente (RN02, RF02, RF12).
 */
@Service
public class InstructorRoleService {

    private final UsuarioDAO usuarioDAO;

    public InstructorRoleService(UsuarioDAO usuarioDAO) {
        this.usuarioDAO = usuarioDAO;
    }

    public void habilitarRolDocenteConAreas(UUID userId, List<UUID> areaIds) throws SQLException {
        if (areaIds == null || areaIds.isEmpty()) {
            throw new IllegalArgumentException("El docente debe seleccionar al menos un área de enseñanza (RF12).");
        }
        usuarioDAO.activarRolDocenteConAreas(userId, areaIds);
    }
}

