package com.openlms.infrastructure.persistence;

import com.openlms.domain.model.LessonProgress;
import org.springframework.stereotype.Repository;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.UUID;

/**
 * DAO para el seguimiento de progreso por lección y segundo exacto del reproductor (public.lesson_progress — RF06).
 */
@Repository
public class ProgresoDAO {

    private final DatabaseConfig databaseConfig;

    public ProgresoDAO(DatabaseConfig databaseConfig) {
        this.databaseConfig = databaseConfig;
    }

    public LessonProgress guardarProgresoLeccion(
            UUID enrollmentId,
            UUID lessonId,
            boolean isCompleted,
            int lastPositionSeconds
    ) throws SQLException {
        String sql = "INSERT INTO public.lesson_progress " +
                "(enrollment_id, lesson_id, is_completed, last_position_seconds, completed_at, updated_at) " +
                "VALUES (?::uuid, ?::uuid, ?, ?, CASE WHEN ? THEN NOW() ELSE NULL END, NOW()) " +
                "ON CONFLICT (enrollment_id, lesson_id) DO UPDATE SET " +
                "is_completed = EXCLUDED.is_completed, " +
                "last_position_seconds = EXCLUDED.last_position_seconds, " +
                "completed_at = COALESCE(public.lesson_progress.completed_at, EXCLUDED.completed_at), " +
                "updated_at = NOW() RETURNING id";

        UUID id = UUID.randomUUID();
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, enrollmentId);
            ps.setObject(2, lessonId);
            ps.setBoolean(3, isCompleted);
            ps.setInt(4, Math.max(0, lastPositionSeconds));
            ps.setBoolean(5, isCompleted);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    id = (UUID) rs.getObject("id");
                }
            }

            try (PreparedStatement psUpdateEnr = conn.prepareStatement(
                    "UPDATE public.enrollments SET last_lesson_id = ?::uuid, last_activity_at = NOW() WHERE id = ?::uuid")) {
                psUpdateEnr.setObject(1, lessonId);
                psUpdateEnr.setObject(2, enrollmentId);
                psUpdateEnr.executeUpdate();
            }
        }
        return new LessonProgress(id, enrollmentId, lessonId, isCompleted, lastPositionSeconds);
    }
}

