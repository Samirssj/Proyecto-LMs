package com.openlms.presentation.controller;

import com.openlms.application.service.ProfileService;
import com.openlms.domain.model.SocialProfile;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.UUID;

/**
 * Controlador REST de Perfil Público y Enlaces Sociales (/api/v1/profile — RF03).
 */
@RestController
@RequestMapping("/api/v1/profile")
public class ProfileController {

    private final ProfileService profileService;

    public ProfileController(ProfileService profileService) {
        this.profileService = profileService;
    }

    @GetMapping("/{userId}")
    public ResponseEntity<SocialProfile> obtenerPerfil(@PathVariable("userId") UUID userId) throws Exception {
        return profileService.obtenerPerfil(userId)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @PutMapping("/{userId}")
    public ResponseEntity<Map<String, Object>> actualizarPerfil(
            @PathVariable("userId") UUID userId,
            @RequestBody SocialProfile profile
    ) {
        try {
            profile.setUserId(userId);
            profileService.actualizarPerfil(profile);
            return ResponseEntity.ok(Map.of("updated", true));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("error", e.getMessage()));
        }
    }
}

