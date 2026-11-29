package com.openlms.infrastructure.persistence;

import com.openlms.domain.model.Lesson;
import org.springframework.stereotype.Repository;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * DAO para Lecciones Polimórficas ('video', 'presentation', 'article') en public.lessons (RF08, RF09).
 */
@Repository
public class LeccionDAO {

    private final DatabaseConfig databaseConfig;

    public LeccionDAO(DatabaseConfig databaseConfig) {
        this.databaseConfig = databaseConfig;
    }

    public List<Lesson> listarPorSeccion(UUID sectionId) throws SQLException {
        String sql = "SELECT id, section_id, title, lesson_type::text, content_url, recurso_archivo_id, " +
                "content_markdown, image_urls::text, duration_seconds, is_free_preview, sort_order " +
                "FROM public.lessons WHERE section_id = ?::uuid ORDER BY sort_order ASC";
        List<Lesson> lessons = new ArrayList<>();
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, sectionId);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    lessons.add(new Lesson(
                            (UUID) rs.getObject("id"),
                            (UUID) rs.getObject("section_id"),
                            rs.getString("title"),
                            rs.getString("lesson_type"),
                            rs.getString("content_url"),
                            (UUID) rs.getObject("recurso_archivo_id"),
                            rs.getString("content_markdown"),
                            rs.getString("image_urls"),
                            rs.getInt("duration_seconds"),
                            rs.getBoolean("is_free_preview"),
                            rs.getInt("sort_order")
                    ));
                }
            }
        }
        return lessons;
    }

    public Lesson crearLeccion(Lesson lesson) throws SQLException {
        String sql = "INSERT INTO public.lessons " +
                "(section_id, title, lesson_type, content_url, recurso_archivo_id, content_markdown, image_urls, duration_seconds, is_free_preview, sort_order, created_at, updated_at) " +
                "VALUES (?::uuid, ?, ?::public.lesson_type_enum, ?, ?::uuid, ?, ?::jsonb, ?, ?, ?, NOW(), NOW()) RETURNING id";
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, lesson.getSectionId());
            ps.setString(2, lesson.getTitle());
            ps.setString(3, lesson.getLessonType());
            ps.setString(4, lesson.getContentUrl());
            ps.setObject(5, lesson.getRecursoArchivoId());
            ps.setString(6, lesson.getContentMarkdown());
            ps.setString(7, lesson.getImageUrlsJson() != null ? lesson.getImageUrlsJson() : "[]");
            ps.setInt(8, lesson.getDurationSeconds());
            ps.setBoolean(9, lesson.isFreePreview());
            ps.setInt(10, lesson.getSortOrder());
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    lesson.setId((UUID) rs.getObject("id"));
                }
            }
        }
        return lesson;
    }

    public void conmutarPreviewLibre(UUID lessonId, boolean isFreePreview) throws SQLException {
        String sql = "UPDATE public.lessons SET is_free_preview = ?, updated_at = NOW() WHERE id = ?::uuid";
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setBoolean(1, isFreePreview);
            ps.setObject(2, lessonId);
            ps.executeUpdate();
        }
    }
}

