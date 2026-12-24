const crypto = require("crypto");
const { REST } = require("@discordjs/rest");
const { Routes } = require("discord-api-types/v10");
const db = require("../../utils/database/kv");

const HASH_KEY = "__commands_hash__";

module.exports = async (client) => {
    try {
        const apiCommands = Array.from(client.slashCommands.values()).map((cmd) => ({
            name: cmd.name,
            description: cmd.description || "",
            type: cmd.type || 1,
            options: Array.isArray(cmd.options) ? cmd.options : [],
            ...(cmd.default_member_permissions !== undefined
                ? { default_member_permissions: String(cmd.default_member_permissions) }
                : {})
        }));

        const payload = JSON.stringify(apiCommands);
        const currentHash = crypto.createHash("sha256").update(payload).digest("hex");
        const savedHash = db.get(HASH_KEY);

        if (savedHash === currentHash) {
            console.log(`[✅] ${apiCommands.length} komut güncel (API isteği atlandı)`);
        } else {
            const rest = new REST({ version: "10" }).setToken(process.env.TOKEN);
            await rest.put(Routes.applicationCommands(client.user.id), {
                body: apiCommands,
            });
            db.set(HASH_KEY, currentHash);
            console.log(`[✅] ${apiCommands.length} komut global olarak başarıyla yüklendi`);
        }
    } catch (error) {
        console.error(`[❌] Komutlar yüklenirken hata: ${error.message}`);
    }

    client.user.setActivity(`/yardım`);
    console.log(`[✅] ${client.user.username} hazır!`);
};
