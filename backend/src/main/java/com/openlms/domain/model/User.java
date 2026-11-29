package com.openlms.domain.model;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Entidad de dominio POO que representa a un usuario de OpenLMS (public.users).
 * Soporta Rol Dual Dinámico Estudiante <-> Docente (RN02, RF02, RF12).
 */
public class User {
    private UUID id;
    private String email;
    private String passwordHash;
    private String fullName;
    private String authProvider; // 'local', 'google', 'microsoft'
    private boolean isInstructor;
    private List<UUID> teachingAreaIds = new ArrayList<>();
    private OffsetDateTime createdAt;
    private OffsetDateTime updatedAt;

    public User() {
        this.isInstructor = false;
        this.authProvider = "local";
    }

    public User(UUID id, String email, String fullName, String authProvider, boolean isInstructor) {
        this.id = id;
        this.email = email;
        this.fullName = fullName;
        this.authProvider = authProvider != null ? authProvider : "local";
        this.isInstructor = isInstructor;
        this.createdAt = OffsetDateTime.now();
        this.updatedAt = OffsetDateTime.now();
    }

    /**
     * Activa el rol docente conservando intacto el historial como estudiante (RN02).
     */
    public void enableInstructorRole() {
        this.isInstructor = true;
        this.updatedAt = OffsetDateTime.now();
    }

    /**
     * Asigna las áreas de enseñanza declaradas por el docente (RF12).
     */
    public void chooseTeachingAreas(List<UUID> areas) {
        if (areas == null || areas.isEmpty()) {
            throw new IllegalArgumentException("El docente debe seleccionar al menos un área de enseñanza (RF12).");
        }
        this.teachingAreaIds = new ArrayList<>(areas);
        enableInstructorRole();
    }

    public void updateProfile(String newFullName) {
        if (newFullName == null || newFullName.isBlank()) {
            throw new IllegalArgumentException("El nombre completo no puede estar vacío.");
        }
        this.fullName = newFullName.trim();
        this.updatedAt = OffsetDateTime.now();
    }

    /**
     * Cambia la contraseña únicamente si el proveedor es 'local' (RF13 CA1-CA4).
     */
    public void changePassword(String newPasswordHash) {
        if (!"local".equalsIgnoreCase(this.authProvider)) {
            throw new IllegalStateException("Las cuentas federadas (Google/Microsoft) gestionan su contraseña en su proveedor externo (RF13 CA4).");
        }
        this.passwordHash = newPasswordHash;
        this.updatedAt = OffsetDateTime.now();
    }

    public String requestPasswordReset() {
        return "RESET-TOKEN-" + UUID.randomUUID();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public String getEmail() { return email; }
    public void setEmail(String email) { this.email = email; }
    public String getPasswordHash() { return passwordHash; }
    public void setPasswordHash(String passwordHash) { this.passwordHash = passwordHash; }
    public String getFullName() { return fullName; }
    public void setFullName(String fullName) { this.fullName = fullName; }
    public String getAuthProvider() { return authProvider; }
    public void setAuthProvider(String authProvider) { this.authProvider = authProvider; }
    public boolean isInstructor() { return isInstructor; }
    public void setInstructor(boolean instructor) { isInstructor = instructor; }
    public List<UUID> getTeachingAreaIds() { return teachingAreaIds; }
    public void setTeachingAreaIds(List<UUID> teachingAreaIds) { this.teachingAreaIds = teachingAreaIds; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
}

