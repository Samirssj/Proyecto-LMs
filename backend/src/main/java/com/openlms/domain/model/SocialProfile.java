package com.openlms.domain.model;

import java.net.URI;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * Entidad de dominio POO para el Perfil Público y Redes Sociales (public.social_profiles — RF03).
 */
public class SocialProfile {
    private UUID userId;
    private String headline;
    private String bio;
    private String avatarUrl;
    private UUID avatarArchivoId;
    private String websiteUrl;
    private String githubUrl;
    private String socialLinksJson;
    private OffsetDateTime updatedAt;

    public SocialProfile() {}

    public SocialProfile(UUID userId, String headline, String bio, String avatarUrl,
                         UUID avatarArchivoId, String websiteUrl, String githubUrl, String socialLinksJson) {
        this.userId = userId;
        this.headline = headline;
        this.bio = bio;
        this.avatarUrl = avatarUrl;
        this.avatarArchivoId = avatarArchivoId;
        this.websiteUrl = websiteUrl;
        this.githubUrl = githubUrl;
        this.socialLinksJson = socialLinksJson != null ? socialLinksJson : "{}";
        this.updatedAt = OffsetDateTime.now();
    }

    /**
     * Valida que las URLs ingresadas tengan esquema HTTP/HTTPS válido antes de persistir (RF03 CA2).
     */
    public boolean validateUrls() {
        return isValidHttpUrl(websiteUrl) && isValidHttpUrl(githubUrl);
    }

    private boolean isValidHttpUrl(String url) {
        if (url == null || url.isBlank()) {
            return true;
        }
        try {
            URI uri = URI.create(url.trim());
            String scheme = uri.getScheme();
            return "http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme);
        } catch (Exception e) {
            return false;
        }
    }

    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public String getHeadline() { return headline; }
    public void setHeadline(String headline) { this.headline = headline; }
    public String getBio() { return bio; }
    public void setBio(String bio) { this.bio = bio; }
    public String getAvatarUrl() { return avatarUrl; }
    public void setAvatarUrl(String avatarUrl) { this.avatarUrl = avatarUrl; }
    public UUID getAvatarArchivoId() { return avatarArchivoId; }
    public void setAvatarArchivoId(UUID avatarArchivoId) { this.avatarArchivoId = avatarArchivoId; }
    public String getWebsiteUrl() { return websiteUrl; }
    public void setWebsiteUrl(String websiteUrl) { this.websiteUrl = websiteUrl; }
    public String getGithubUrl() { return githubUrl; }
    public void setGithubUrl(String githubUrl) { this.githubUrl = githubUrl; }
    public String getSocialLinksJson() { return socialLinksJson; }
    public void setSocialLinksJson(String socialLinksJson) { this.socialLinksJson = socialLinksJson; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
}

