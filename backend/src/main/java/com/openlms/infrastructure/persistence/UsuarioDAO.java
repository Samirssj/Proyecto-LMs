package com.openlms.infrastructure.persistence;

import com.openlms.domain.model.User;
import org.springframework.stereotype.Repository;

import java.sql.Array;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * DAO para operaciones sobre public.users y public.instructor_teaching_areas.
 */
@Repository
public class UsuarioDAO {

    private final DatabaseConfig databaseConfig;

    public UsuarioDAO(DatabaseConfig databaseConfig) {
        this.databaseConfig = databaseConfig;
    }

    public Optional<User> buscarPorId(UUID id) throws SQLException {
        String sql = "SELECT id, email, full_name, auth_provider, is_instructor FROM public.users WHERE id = ?::uuid";
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, id);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    return Optional.of(new User(
                            (UUID) rs.getObject("id"),
                            rs.getString("email"),
                            rs.getString("full_name"),
                            rs.getString("auth_provider"),
                            rs.getBoolean("is_instructor")
                    ));
                }
            }
        }
        return Optional.empty();
    }

    public Optional<User> buscarPorEmail(String email) throws SQLException {
        String sql = "SELECT id, email, full_name, auth_provider, is_instructor FROM public.users WHERE LOWER(email) = LOWER(?)";
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, email);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    return Optional.of(new User(
                            (UUID) rs.getObject("id"),
                            rs.getString("email"),
                            rs.getString("full_name"),
                            rs.getString("auth_provider"),
                            rs.getBoolean("is_instructor")
                    ));
                }
            }
        }
        return Optional.empty();
    }

    public void activarRolDocenteConAreas(UUID userId, List<UUID> areaIds) throws SQLException {
        try (Connection conn = databaseConfig.getConnection()) {
            conn.setAutoCommit(false);
            try {
                try (PreparedStatement psUpdate = conn.prepareStatement(
                        "UPDATE public.users SET is_instructor = TRUE, updated_at = NOW() WHERE id = ?::uuid")) {
                    psUpdate.setObject(1, userId);
                    psUpdate.executeUpdate();
                }

                try (PreparedStatement psDel = conn.prepareStatement(
                        "DELETE FROM public.instructor_teaching_areas WHERE instructor_id = ?::uuid")) {
                    psDel.setObject(1, userId);
                    psDel.executeUpdate();
                }

                try (PreparedStatement psIns = conn.prepareStatement(
                        "INSERT INTO public.instructor_teaching_areas (instructor_id, area_id, assigned_at) VALUES (?::uuid, ?::uuid, NOW())")) {
                    for (UUID areaId : areaIds) {
                        psIns.setObject(1, userId);
                        psIns.setObject(2, areaId);
                        psIns.addBatch();
                    }
                    psIns.executeBatch();
                }

                conn.commit();
            } catch (SQLException ex) {
                conn.rollback();
                throw ex;
            } finally {
                conn.setAutoCommit(true);
            }
        }
    }
}

