package com.openlms.infrastructure.persistence;

import org.springframework.stereotype.Repository;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.util.UUID;

/**
 * DAO para registrar incidentes de acceso denegado (401 Unauthorized y 403 Forbidden)
 * en public.access_audit_logs (RF01 CA3, EAC-02, RP05).
 */
@Repository
public class AuditoriaDAO {

    private final DatabaseConfig databaseConfig;

    public AuditoriaDAO(DatabaseConfig databaseConfig) {
        this.databaseConfig = databaseConfig;
    }

    public void registrarAccesoDenegado(
            UUID userId,
            String ipAddress,
            String endpoint,
            String httpMethod,
            int httpStatus,
            String reason
    ) {
        String sql = "INSERT INTO public.access_audit_logs " +
                "(user_id, ip_address, endpoint, http_method, http_status, reason, occurred_at) " +
                "VALUES (?::uuid, ?, ?, ?, ?, ?, NOW())";

        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, userId);
            ps.setString(2, ipAddress != null ? ipAddress : "127.0.0.1");
            ps.setString(3, endpoint);
            ps.setString(4, httpMethod);
            ps.setInt(5, httpStatus);
            ps.setString(6, reason);
            ps.executeUpdate();
        } catch (SQLException e) {
            System.err.println("Error al registrar auditoría en access_audit_logs: " + e.getMessage());
        }
    }
}

