package com.openlms.infrastructure.persistence;

import com.openlms.domain.model.Section;
import org.springframework.stereotype.Repository;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * DAO para public.sections.
 */
@Repository
public class SeccionDAO {

    private final DatabaseConfig databaseConfig;

    public SeccionDAO(DatabaseConfig databaseConfig) {
        this.databaseConfig = databaseConfig;
    }

    public List<Section> listarPorCurso(UUID courseId) throws SQLException {
        String sql = "SELECT id, course_id, title, sort_order FROM public.sections WHERE course_id = ?::uuid ORDER BY sort_order ASC";
        List<Section> sections = new ArrayList<>();
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, courseId);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    sections.add(new Section(
                            (UUID) rs.getObject("id"),
                            (UUID) rs.getObject("course_id"),
                            rs.getString("title"),
                            rs.getInt("sort_order")
                    ));
                }
            }
        }
        return sections;
    }

    public Section crearSeccion(Section section) throws SQLException {
        String sql = "INSERT INTO public.sections (course_id, title, sort_order, created_at) " +
                "VALUES (?::uuid, ?, ?, NOW()) RETURNING id";
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, section.getCourseId());
            ps.setString(2, section.getTitle());
            ps.setInt(3, section.getSortOrder());
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    section.setId((UUID) rs.getObject("id"));
                }
            }
        }
        return section;
    }
}

