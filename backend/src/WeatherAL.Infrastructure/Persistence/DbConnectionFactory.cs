using System.Data.Common;
using Microsoft.Data.SqlClient;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Configuration;

namespace WeatherAL.Infrastructure.Persistence;

public enum DatabaseDialect
{
    SqlServer,
    Sqlite
}

public interface IDbConnectionFactory
{
    DatabaseDialect Dialect { get; }
    DbConnection CreateConnection();
}

public class DbConnectionFactory : IDbConnectionFactory
{
    private readonly string _connectionString;
    public DatabaseDialect Dialect { get; }

    public DbConnectionFactory(IConfiguration configuration)
    {
        var provider = configuration["DatabaseProvider"] ?? "SqlServer";
        if (string.Equals(provider, "Sqlite", StringComparison.OrdinalIgnoreCase))
        {
            Dialect = DatabaseDialect.Sqlite;
            _connectionString = configuration.GetConnectionString("SqliteConnection")
                ?? "Data Source=weatheral_dev.db";
        }
        else
        {
            Dialect = DatabaseDialect.SqlServer;
            _connectionString = configuration.GetConnectionString("SqlServerConnection")
                ?? throw new InvalidOperationException("Connection string 'SqlServerConnection' is missing.");
        }
    }

    public DbConnection CreateConnection()
    {
        return Dialect == DatabaseDialect.Sqlite
            ? new SqliteConnection(_connectionString)
            : new SqlConnection(_connectionString);
    }
}
