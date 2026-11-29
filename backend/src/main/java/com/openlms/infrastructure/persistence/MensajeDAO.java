package com.openlms.infrastructure.persistence;

import com.openlms.domain.model.DirectMessage;
import org.springframework.stereotype.Repository;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * DAO para Mensajería Directa Estudiante <-> Docente (public.direct_messages — RN05, RF07).
 */
@Repository
public class MensajeDAO {

    private final DatabaseConfig databaseConfig;

    public MensajeDAO(DatabaseConfig databaseConfig) {
        this.databaseConfig = databaseConfig;
    }

    public List<DirectMessage> listarPorCurso(UUID courseId, UUID userId) throws SQLException {
        String sql = "SELECT id, course_id, sender_id, receiver_id, message_text, is_read " +
                "FROM public.direct_messages " +
                "WHERE course_id = ?::uuid AND (sender_id = ?::uuid OR receiver_id = ?::uuid) " +
                "ORDER BY sent_at ASC";
        List<DirectMessage> list = new ArrayList<>();
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, courseId);
            ps.setObject(2, userId);
            ps.setObject(3, userId);
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    list.add(new DirectMessage(
                            (UUID) rs.getObject("id"),
                            (UUID) rs.getObject("course_id"),
                            (UUID) rs.getObject("sender_id"),
                            (UUID) rs.getObject("receiver_id"),
                            rs.getString("message_text"),
                            rs.getBoolean("is_read")
                    ));
                }
            }
        }
        return list;
    }

    public DirectMessage insertarMensaje(DirectMessage msg) throws SQLException {
        String sql = "INSERT INTO public.direct_messages " +
                "(course_id, sender_id, receiver_id, message_text, is_read, sent_at) " +
                "VALUES (?::uuid, ?::uuid, ?::uuid, ?, FALSE, NOW()) RETURNING id";
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, msg.getCourseId());
            ps.setObject(2, msg.getSenderId());
            ps.setObject(3, msg.getReceiverId());
            ps.setString(4, msg.getMessageText());
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    msg.setId((UUID) rs.getObject("id"));
                }
            }
        }
        return msg;
    }
}

