package com.openlms.presentation.controller;

import com.openlms.application.service.CourseStudioService;
import com.openlms.domain.model.Course;
import com.openlms.domain.model.Lesson;
import com.openlms.domain.model.Section;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Controlador REST exclusivo de Course Studio (/api/v1/studio/** — RF08, RF09, RF14).
 * Protegido por RbacSecurityFilter (< 30 ms).
 */
@RestController
@RequestMapping("/api/v1/studio")
public class CourseStudioController {

    private final CourseStudioService studioService;

    public CourseStudioController(CourseStudioService studioService) {
        this.studioService = studioService;
    }

    @GetMapping("/courses")
    public ResponseEntity<List<Course>> listarMisCursos(@RequestParam("instructor_id") UUID instructorId) throws Exception {
        return ResponseEntity.ok(studioService.listarCursosDelDocente(instructorId));
    }

    @PostMapping("/courses")
    public ResponseEntity<Course> crearCursoBorrador(@RequestBody Course course) throws Exception {
        Course created = studioService.crearCursoBorrador(course);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PutMapping("/courses/{id}")
    public ResponseEntity<Course> actualizarCurso(@PathVariable("id") UUID id, @RequestBody Course course) throws Exception {
        course.setId(id);
        studioService.actualizarCurso(course);
        return ResponseEntity.ok(course);
    }

    @PatchMapping("/courses/{id}/publish")
    public ResponseEntity<Map<String, Object>> publicarCurso(@PathVariable("id") UUID id) throws Exception {
        studioService.publicarCurso(id);
        return ResponseEntity.ok(Map.of("id", id, "is_published", true));
    }

    @PatchMapping("/courses/{id}/unpublish")
    public ResponseEntity<Map<String, Object>> despublicarCurso(@PathVariable("id") UUID id) throws Exception {
        studioService.despublicarCurso(id);
        return ResponseEntity.ok(Map.of("id", id, "is_published", false));
    }

    @PostMapping("/sections")
    public ResponseEntity<Section> crearSeccion(@RequestBody Section section) throws Exception {
        return ResponseEntity.status(HttpStatus.CREATED).body(studioService.agregarSeccion(section));
    }

    @PostMapping("/lessons")
    public ResponseEntity<Lesson> crearLeccion(@RequestBody Lesson lesson) throws Exception {
        return ResponseEntity.status(HttpStatus.CREATED).body(studioService.agregarLeccion(lesson));
    }

    @PatchMapping("/lessons/{id}/preview")
    public ResponseEntity<Map<String, Object>> conmutarPreviewLibre(
            @PathVariable("id") UUID lessonId,
            @RequestBody Map<String, Boolean> body
    ) throws Exception {
        boolean isFreePreview = Boolean.TRUE.equals(body.get("is_free_preview"));
        studioService.conmutarPreviewLibre(lessonId, isFreePreview);
        return ResponseEntity.ok(Map.of("id", lessonId, "is_free_preview", isFreePreview));
    }
}

