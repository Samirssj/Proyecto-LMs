package com.openlms.application.service;

import com.openlms.domain.model.DirectMessage;
import com.openlms.infrastructure.persistence.AuditoriaDAO;
import com.openlms.infrastructure.persistence.MatriculaDAO;
import com.openlms.infrastructure.persistence.MensajeDAO;
import org.springframework.stereotype.Service;

import java.sql.SQLException;
import java.util.List;
import java.util.UUID;

/**
 * Servicio de Mensajería Directa Contextual Privada validando Matrícula Activa (RN05, RF07).
 */
@Service
public class DirectMessageService {

    private final MensajeDAO mensajeDAO;
    private final MatriculaDAO matriculaDAO;
    private final AuditoriaDAO auditoriaDAO;

    public DirectMessageService(MensajeDAO mensajeDAO, MatriculaDAO matriculaDAO, AuditoriaDAO auditoriaDAO) {
        this.mensajeDAO = mensajeDAO;
        this.matriculaDAO = matriculaDAO;
        this.auditoriaDAO = auditoriaDAO;
    }

    public List<DirectMessage> listarMensajesDeCurso(UUID courseId, UUID userId) throws SQLException {
        return mensajeDAO.listarPorCurso(courseId, userId);
    }

    public DirectMessage enviarMensajePrivado(DirectMessage msg, String ipAddress) throws SQLException {
        if (matriculaDAO.buscarMatricula(msg.getSenderId(), msg.getCourseId()).isEmpty()) {
            auditoriaDAO.registrarAccesoDenegado(
                    msg.getSenderId(),
                    ipAddress,
                    "/api/v1/messages",
                    "POST",
                    403,
                    "RN05: Intento de envío de mensaje directo sin matrícula activa en el curso"
            );
            throw new SecurityException("403 Forbidden: Debes estar matriculado en el curso para enviar mensajes al docente (RN05).");
        }
        return mensajeDAO.insertarMensaje(msg);
    }
}

