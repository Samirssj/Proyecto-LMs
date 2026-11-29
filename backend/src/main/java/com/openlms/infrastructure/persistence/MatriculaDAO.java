package com.openlms.infrastructure.persistence;

import com.openlms.domain.model.Enrollment;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Optional;
import java.util.UUID;

/**
 * DAO para Matrículas Gratuitas (public.enrollments — RN01, RN06) y Favoritos (public.course_favorites).
 */
@Repository
public class MatriculaDAO {

    private final DatabaseConfig databaseConfig;

    public MatriculaDAO(DatabaseConfig databaseConfig) {
        this.databaseConfig = databaseConfig;
    }

    public Optional<Enrollment> buscarMatricula(UUID studentId, UUID courseId) throws SQLException {
        String sql = "SELECT id, student_id, course_id, is_favorite, progress_percent, last_lesson_id " +
                "FROM public.enrollments WHERE student_id = ?::uuid AND course_id = ?::uuid";
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, studentId);
            ps.setObject(2, courseId);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    return Optional.of(new Enrollment(
                            (UUID) rs.getObject("id"),
                            (UUID) rs.getObject("student_id"),
                            (UUID) rs.getObject("course_id"),
                            rs.getBoolean("is_favorite"),
                            rs.getBigDecimal("progress_percent"),
                            (UUID) rs.getObject("last_lesson_id")
                    ));
                }
            }
        }
        return Optional.empty();
    }

    public Enrollment crearMatriculaGratuita(UUID studentId, UUID courseId) throws SQLException {
        String sql = "INSERT INTO public.enrollments " +
                "(student_id, course_id, is_favorite, progress_percent, enrolled_at, last_activity_at) " +
                "VALUES (?::uuid, ?::uuid, FALSE, 0, NOW(), NOW()) RETURNING id";
        UUID id = UUID.randomUUID();
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, studentId);
            ps.setObject(2, courseId);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    id = (UUID) rs.getObject("id");
                }
            }
        }
        return new Enrollment(id, studentId, courseId, false, BigDecimal.ZERO, null);
    }

    public boolean conmutarFavorito(UUID userId, UUID courseId) throws SQLException {
        try (Connection conn = databaseConfig.getConnection()) {
            boolean exists;
            try (PreparedStatement psCheck = conn.prepareStatement(
                    "SELECT 1 FROM public.course_favorites WHERE user_id = ?::uuid AND course_id = ?::uuid")) {
                psCheck.setObject(1, userId);
                psCheck.setObject(2, courseId);
                try (ResultSet rs = psCheck.executeQuery()) {
                    exists = rs.next();
                }
            }
            if (exists) {
                try (PreparedStatement psDel = conn.prepareStatement(
                        "DELETE FROM public.course_favorites WHERE user_id = ?::uuid AND course_id = ?::uuid")) {
                    psDel.setObject(1, userId);
                    psDel.setObject(2, courseId);
                    psDel.executeUpdate();
                }
                return false;
            } else {
                try (PreparedStatement psIns = conn.prepareStatement(
                        "INSERT INTO public.course_favorites (user_id, course_id, created_at) VALUES (?::uuid, ?::uuid, NOW())")) {
                    psIns.setObject(1, userId);
                    psIns.setObject(2, courseId);
                    psIns.executeUpdate();
                }
                return true;
            }
        }
    }
}

