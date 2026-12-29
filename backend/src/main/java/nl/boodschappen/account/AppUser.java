package nl.boodschappen.account;

import java.util.UUID;

record AppUser(UUID id, String username, String displayName, String passwordHash) {
}
