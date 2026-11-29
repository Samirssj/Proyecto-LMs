package com.openlms.presentation.controller;

import com.openlms.application.service.AuthService;
import com.openlms.application.service.InstructorRoleService;
import com.openlms.domain.model.User;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Controlador REST de Autenticación y Activación del Rol Docente (/api/v1/auth y /api/v1/users/enable-instructor).
 */
@RestController
@RequestMapping("/api/v1")
public class AuthController {

    private final AuthService authService;
    private final InstructorRoleService instructorRoleService;

    public AuthController(AuthService authService, InstructorRoleService instructorRoleService) {
        this.authService = authService;
        this.instructorRoleService = instructorRoleService;
    }

    @PostMapping("/auth/login")
    public ResponseEntity<Map<String, Object>> login(
            @RequestBody Map<String, String> payload,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        try {
            String email = payload.getOrDefault("email", "");
            Optional<User> userOpt = authService.autenticarUsuario(email, request.getRemoteAddr());
            if (userOpt.isEmpty()) {
                return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                        .body(Map.of("status", 401, "error", "401 Unauthorized: Credenciales inválidas"));
            }

            User user = userOpt.get();
            String token = "jwt-openlms-" + user.getId();
            Cookie cookie = new Cookie("OPENLMS_TOKEN", token);
            cookie.setHttpOnly(true);
            cookie.setPath("/");
            response.addCookie(cookie);

            return ResponseEntity.ok(Map.of(
                    "token", token,
                    "user", user
            ));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/auth/register")
    public ResponseEntity<Map<String, Object>> register(@RequestBody Map<String, String> payload) {
        String email = payload.getOrDefault("email", "");
        String fullName = payload.getOrDefault("full_name", "Estudiante OpenLMS");
        User newUser = new User(UUID.randomUUID(), email, fullName, "local", false);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("user", newUser));
    }

    @PostMapping("/users/enable-instructor")
    public ResponseEntity<Map<String, Object>> enableInstructor(@RequestBody Map<String, Object> payload) {
        try {
            UUID userId = UUID.fromString(String.valueOf(payload.get("user_id")));
            @SuppressWarnings("unchecked")
            List<String> rawAreas = (List<String>) payload.get("area_ids");
            List<UUID> areaIds = rawAreas.stream().map(UUID::fromString).toList();

            instructorRoleService.habilitarRolDocenteConAreas(userId, areaIds);
            return ResponseEntity.ok(Map.of("is_instructor", true, "area_ids", areaIds));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }
}

