package com.openlms.presentation.controller;

import com.openlms.application.service.DirectMessageService;
import com.openlms.domain.model.DirectMessage;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Controlador REST de Mensajería Directa Estudiante <-> Docente (/api/v1/messages — RN05, RF07).
 */
@RestController
@RequestMapping("/api/v1/messages")
public class MessageController {

    private final DirectMessageService messageService;

    public MessageController(DirectMessageService messageService) {
        this.messageService = messageService;
    }

    @GetMapping("/{courseId}")
    public ResponseEntity<List<DirectMessage>> listarMensajes(
            @PathVariable("courseId") UUID courseId,
            @RequestParam("user_id") UUID userId
    ) throws Exception {
        return ResponseEntity.ok(messageService.listarMensajesDeCurso(courseId, userId));
    }

    @PostMapping
    public ResponseEntity<?> enviarMensaje(
            @RequestBody DirectMessage message,
            HttpServletRequest request
    ) {
        try {
            DirectMessage created = messageService.enviarMensajePrivado(message, request.getRemoteAddr());
            return ResponseEntity.status(HttpStatus.CREATED).body(created);
        } catch (SecurityException se) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("status", 403, "error", se.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("error", e.getMessage()));
        }
    }
}

