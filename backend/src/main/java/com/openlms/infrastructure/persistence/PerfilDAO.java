package com.openlms.infrastructure.persistence;

import com.openlms.domain.model.SocialProfile;
import org.springframework.stereotype.Repository;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Optional;
import java.util.UUID;

/**
 * DAO para public.social_profiles (RF03).
 */
@Repository
public class PerfilDAO {

    private final DatabaseConfig databaseConfig;

    public PerfilDAO(DatabaseConfig databaseConfig) {
        this.databaseConfig = databaseConfig;
    }

    public Optional<SocialProfile> obtenerPorUsuario(UUID userId) throws SQLException {
        String sql = "SELECT user_id, headline, bio, avatar_url, avatar_archivo_id, website_url, github_url, social_links::text " +
                "FROM public.social_profiles WHERE user_id = ?::uuid";
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, userId);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    return Optional.of(new SocialProfile(
                            (UUID) rs.getObject("user_id"),
                            rs.getString("headline"),
                            rs.getString("bio"),
                            rs.getString("avatar_url"),
                            (UUID) rs.getObject("avatar_archivo_id"),
                            rs.getString("website_url"),
                            rs.getString("github_url"),
                            rs.getString("social_links")
                    ));
                }
            }
        }
        return Optional.empty();
    }

    public void guardarPerfil(SocialProfile profile) throws SQLException {
        String sql = "INSERT INTO public.social_profiles " +
                "(user_id, headline, bio, avatar_url, avatar_archivo_id, website_url, github_url, social_links, updated_at) " +
                "VALUES (?::uuid, ?, ?, ?, ?::uuid, ?, ?, ?::jsonb, NOW()) " +
                "ON CONFLICT (user_id) DO UPDATE SET " +
                "headline = EXCLUDED.headline, bio = EXCLUDED.bio, avatar_url = EXCLUDED.avatar_url, " +
                "avatar_archivo_id = EXCLUDED.avatar_archivo_id, website_url = EXCLUDED.website_url, " +
                "github_url = EXCLUDED.github_url, social_links = EXCLUDED.social_links, updated_at = NOW()";
        try (Connection conn = databaseConfig.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setObject(1, profile.getUserId());
            ps.setString(2, profile.getHeadline());
            ps.setString(3, profile.getBio());
            ps.setString(4, profile.getAvatarUrl());
            ps.setObject(5, profile.getAvatarArchivoId());
            ps.setString(6, profile.getWebsiteUrl());
            ps.setString(7, profile.getGithubUrl());
            ps.setString(8, profile.getSocialLinksJson() != null ? profile.getSocialLinksJson() : "{}");
            ps.executeUpdate();
        }
    }
}

