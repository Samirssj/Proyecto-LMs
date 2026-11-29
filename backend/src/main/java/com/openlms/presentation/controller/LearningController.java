package com.openlms.presentation.controller;

import com.openlms.application.service.LearningProgressService;
import com.openlms.domain.model.Enrollment;
import com.openlms.domain.model.LessonProgress;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Controlador REST de Matrícula Gratuita Directa (RN01, RN06), Favoritos y Progreso por Segundo (RF06).
 */
@RestController
@RequestMapping("/api/v1")
public class LearningController {

    private final LearningProgressService learningService;

    public LearningController(LearningProgressService learningService) {
        this.learningService = learningService;
    }

    @PostMapping("/courses/{id}/enroll")
    public ResponseEntity<Map<String, Object>> inscribirGratis(
            @PathVariable("id") UUID courseId,
            @RequestBody Map<String, String> payload
    ) throws Exception {
        UUID studentId = UUID.fromString(payload.get("student_id"));
        Optional<Enrollment> existing = learningService.buscarMatriculaExistente(studentId, courseId);
        if (existing.isPresent()) {
            // RN01 & RN06: Si ya está matriculado, devuelve HTTP 409 Conflict y redirige al Course Player
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("status", 409, "enrollment", existing.get()));
        }

        Enrollment created = learningService.inscribirGratis(studentId, courseId);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("status", 201, "enrollment", created));
    }

    @PostMapping("/courses/{id}/favorite")
    public ResponseEntity<Map<String, Object>> conmutarFavorito(
            @PathVariable("id") UUID courseId,
            @RequestBody Map<String, String> payload
    ) throws Exception {
        UUID userId = UUID.fromString(payload.get("user_id"));
        boolean isFav = learningService.conmutarFavorito(userId, courseId);
        return ResponseEntity.ok(Map.of("is_favorite", isFav));
    }

    @PutMapping("/learning/progress")
    public ResponseEntity<LessonProgress> actualizarProgreso(@RequestBody Map<String, Object> payload) throws Exception {
        UUID enrollmentId = UUID.fromString(String.valueOf(payload.get("enrollment_id")));
        UUID lessonId = UUID.fromString(String.valueOf(payload.get("lesson_id")));
        boolean isCompleted = Boolean.parseBoolean(String.valueOf(payload.getOrDefault("is_completed", false)));
        int lastPos = Integer.parseInt(String.valueOf(payload.getOrDefault("last_position_seconds", 0)));

        LessonProgress saved = learningService.actualizarProgresoLeccion(enrollmentId, lessonId, isCompleted, lastPos);
        return ResponseEntity.ok(saved);
    }
}

