package com.openlms.infrastructure.persistence;

import com.openlms.domain.model.Course;
import org.springframework.stereotype.Repository;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * DAO para public.courses y las funciones RPC count_enrolled y unpublish_course.
 */
@Repository
public class CursoDAO {

    private final DatabaseConfig databaseConfig;

    public CursoDAO(DatabaseConfig databaseConfig) {
        this.databaseConfig = databaseConfig;
    }

    public List<Course> listarCursosPublicados(UUID areaId, String q) throws SQLException {
        StringBuilder sql = new StringBuilder(
                "SELECT id, instructor_id, area_id, title, slug, description, thumbnail_url, thumbnail_archivo_id, is_published " +
                "FROM public.courses WHERE is_published = TRUE ");
        if (areaId != null) {
            sql.append("AND area_id = ?::uuid ");
        }
        if (q != null && !q.isBlank()) {
            sql.append("AND (LOWER(title) LIKE LOWER(?) OR LOWER(description) LIKE LOWER(?)) ");
        }
        sql.append("ORDER BY created_at DESC");

        List<Course> result = new ArrayList<>();
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql.toString())) {
            int idx = 1;
            if (areaId != null) {
                ps.setObject(idx++, areaId);
            }
            if (q != null && !q.isBlank()) {
                String pattern = "%" + q.trim() + "%";
                ps.setString(idx++, pattern);
                ps.setString(idx, pattern);
            }
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    Course c = mapRow(rs);
                    c.setEnrolledStudentsCount(contarInscritosRpc(conn, c.getId()));
                    result.add(c);
                }
            }
        }
        return result;
    }

    public List<Course> listarPorInstructor(UUID instructorId) throws SQLException {
        String sql = "SELECT id, instructor_id, area_id, title, slug, description, thumbnail_url, thumbnail_archivo_id, is_published " +
                "FROM public.courses WHERE instructor_id = ?::uuid ORDER BY created_at DESC";
        List<Course> result = new ArrayList<>();
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, instructorId);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    Course c = mapRow(rs);
                    c.setEnrolledStudentsCount(contarInscritosRpc(conn, c.getId()));
                    result.add(c);
                }
            }
        }
        return result;
    }

    public Optional<Course> buscarPorSlug(String slug) throws SQLException {
        String sql = "SELECT id, instructor_id, area_id, title, slug, description, thumbnail_url, thumbnail_archivo_id, is_published " +
                "FROM public.courses WHERE slug = ?";
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, slug);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    Course c = mapRow(rs);
                    c.setEnrolledStudentsCount(contarInscritosRpc(conn, c.getId()));
                    return Optional.of(c);
                }
            }
        }
        return Optional.empty();
    }

    public Course crearCursoBorrador(Course course) throws SQLException {
        String sql = "INSERT INTO public.courses " +
                "(instructor_id, area_id, title, slug, description, thumbnail_url, thumbnail_archivo_id, is_published, created_at, updated_at) " +
                "VALUES (?::uuid, ?::uuid, ?, ?, ?, ?, ?::uuid, FALSE, NOW(), NOW()) RETURNING id";
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, course.getInstructorId());
            ps.setObject(2, course.getAreaId());
            ps.setString(3, course.getTitle());
            ps.setString(4, course.getSlug());
            ps.setString(5, course.getDescription());
            ps.setString(6, course.getThumbnailUrl());
            ps.setObject(7, course.getThumbnailArchivoId());
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    course.setId((UUID) rs.getObject("id"));
                }
            }
        }
        course.setPublished(false);
        return course;
    }

    public void actualizarCurso(Course course) throws SQLException {
        String sql = "UPDATE public.courses SET area_id = ?::uuid, title = ?, slug = ?, description = ?, " +
                "thumbnail_url = ?, thumbnail_archivo_id = ?::uuid, updated_at = NOW() WHERE id = ?::uuid";
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, course.getAreaId());
            ps.setString(2, course.getTitle());
            ps.setString(3, course.getSlug());
            ps.setString(4, course.getDescription());
            ps.setString(5, course.getThumbnailUrl());
            ps.setObject(6, course.getThumbnailArchivoId());
            ps.setObject(7, course.getId());
            ps.executeUpdate();
        }
    }

    public void publicarCurso(UUID courseId) throws SQLException {
        String sql = "UPDATE public.courses SET is_published = TRUE, updated_at = NOW() WHERE id = ?::uuid";
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, courseId);
            ps.executeUpdate();
        }
    }

    public void despublicarCursoRpc(UUID courseId) throws SQLException {
        String sql = "SELECT public.unpublish_course(?::uuid)";
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, courseId);
            ps.execute();
        } catch (SQLException e) {
            try (Connection conn = databaseConfig.getConnection();
                 PreparedStatement ps = conn.prepareStatement(
                         "UPDATE public.courses SET is_published = FALSE, updated_at = NOW() WHERE id = ?::uuid")) {
                ps.setObject(1, courseId);
                ps.executeUpdate();
            }
        }
    }

    private int contarInscritosRpc(Connection conn, UUID courseId) {
        String sql = "SELECT public.count_enrolled(?::uuid)";
        try (PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, courseId);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    return rs.getInt(1);
                }
            }
        } catch (SQLException ignored) {}
        return 0;
    }

    private Course mapRow(ResultSet rs) throws SQLException {
        return new Course(
                (UUID) rs.getObject("id"),
                (UUID) rs.getObject("instructor_id"),
                (UUID) rs.getObject("area_id"),
                rs.getString("title"),
                rs.getString("slug"),
                rs.getString("description"),
                rs.getString("thumbnail_url"),
                (UUID) rs.getObject("thumbnail_archivo_id"),
                rs.getBoolean("is_published")
        );
    }
}

